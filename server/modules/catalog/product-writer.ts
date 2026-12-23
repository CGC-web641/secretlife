import "server-only";
import type { CacheInvalidation } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Tx } from "@/server/db/client";
import { NotFoundError, ValidationError } from "@/server/lib/errors";
import type { ProductStatus } from "@/shared/catalog";
import type { ProductDetails } from "@/shared/schemas/catalog";
import type { SlugHistory } from "./catalog-writes";
import { productChange } from "./domain/cache-changes";
import { publishProblems } from "./domain/publish-rules";
import { isUsableCatalogImage, type CatalogImageSource, type ProductLinks, type ProductRecord, type ProductRepository } from "./ports";

export interface ProductWriterDeps {
  readonly clock: Clock;
  readonly random: Random;
  readonly products: ProductRepository;
  readonly images: CatalogImageSource;
  readonly slugs: SlugHistory;
}

export type LinkChanges = Partial<{
  readonly categoryIds: readonly string[];
  readonly sizes: ProductLinks["sizes"];
  readonly colourIds: readonly string[];
  readonly frameTypeIds: readonly string[];
  readonly images: readonly { readonly uploadId: string; readonly alt: string }[];
}>;

const MISSING: Record<keyof LinkChanges, string> = {
  categoryIds: "One of the chosen subcategories no longer exists. Refresh and try again.",
  sizes: "One of the chosen sizes no longer exists. Refresh and try again.",
  colourIds: "One of the chosen colours no longer exists. Refresh and try again.",
  frameTypeIds: "One of the chosen frame types no longer exists. Refresh and try again.",
  images: "One of the chosen images no longer exists. Refresh and try again.",
};

/**
 * The steps product writes share (details, links, status, cache purge), each inside the caller's
 * transaction. Not a service: the product services own authorization and auditing.
 */
export class ProductWriter {
  constructor(private readonly d: ProductWriterDeps) {}

  async existing(tx: Tx, id: string): Promise<ProductRecord> {
    const product = await this.d.products.find(tx, id);
    if (!product) throw new NotFoundError();
    return product;
  }

  /**
   * Creates (as a draft) or updates a product's details. Changing the slug of an active product
   * leaves a 308 redirect from the old URL.
   */
  async writeDetails(tx: Tx, before: ProductRecord | null, details: ProductDetails): Promise<{ readonly after: ProductRecord; readonly redirectedFrom: string | null }> {
    if (await this.d.products.slugTaken(tx, details.slug, before?.id ?? null)) {
      throw new ValidationError(undefined, { "details.slug": ["Another product already uses this URL handle."] });
    }
    const now = this.d.clock.now();
    const base = before ?? { id: this.d.random.uuid(), status: "draft" as const, sort: await this.d.products.nextSort(tx), createdAt: now };
    const blank = (v: string | null): string | null => (v && v !== "" ? v : null);
    const after: ProductRecord = {
      ...base,
      ...details,
      included: details.included.filter((item) => item !== ""),
      discountEndsAt: details.discountEndsAt ? new Date(details.discountEndsAt) : null,
      seoTitle: blank(details.seoTitle),
      seoDescription: blank(details.seoDescription),
      updatedAt: now,
    };
    await this.d.products.save(tx, after);
    const moved = before ? await this.d.slugs.move(tx, "product", { from: before.slug, to: after.slug, live: before.status === "active" }) : false;
    return { after, redirectedFrom: moved && before ? before.slug : null };
  }

  /** Replaces the given link sets. Images must be verified catalogue uploads. */
  async writeLinks(tx: Tx, productId: string, links: LinkChanges): Promise<void> {
    if (links.images) await this.checkImages(tx, links.images);
    const results: [keyof LinkChanges, boolean][] = [];
    if (links.categoryIds) results.push(["categoryIds", await this.d.products.replaceCategories(tx, productId, links.categoryIds)]);
    if (links.sizes) results.push(["sizes", await this.d.products.replaceSizes(tx, productId, links.sizes)]);
    if (links.colourIds) results.push(["colourIds", await this.d.products.replaceColours(tx, productId, links.colourIds)]);
    if (links.frameTypeIds) results.push(["frameTypeIds", await this.d.products.replaceFrameTypes(tx, productId, links.frameTypeIds)]);
    if (links.images) {
      const rows = links.images.map((image) => ({ ...image, id: this.d.random.uuid() }));
      results.push(["images", await this.d.products.replaceImages(tx, productId, rows)]);
    }
    const failed = results.filter(([, ok]) => !ok).map(([field]) => field);
    if (failed.length > 0) throw new ValidationError(undefined, Object.fromEntries(failed.map((field) => [field, [MISSING[field]]])));
  }

  /** Moves a product to `status`. Publishing checks the publish rules against its current links. */
  async writeStatus(tx: Tx, product: ProductRecord, status: ProductStatus): Promise<ProductRecord> {
    if (status === "active") {
      const problems = publishProblems(product, await this.d.products.links(tx, product.id));
      if (problems) throw new ValidationError("Finish these before publishing.", problems);
    }
    if (status === product.status) return product;
    const after: ProductRecord = { ...product, status, updatedAt: this.d.clock.now() };
    await this.d.products.save(tx, after);
    return after;
  }

  /** Category slugs the product is in now; call before and after a change to purge both. */
  categorySlugs(tx: Tx, productId: string): Promise<string[]> {
    return this.d.products.categorySlugs(tx, productId);
  }

  change(productSlugs: readonly string[], categorySlugs: readonly string[]): CacheInvalidation {
    return productChange(productSlugs, categorySlugs);
  }

  private async checkImages(tx: Tx, images: readonly { readonly uploadId: string }[]): Promise<void> {
    const found = new Map((await this.d.images.findMany(tx, images.map((i) => i.uploadId))).map((u) => [u.id, u]));
    const errors: Record<string, string[]> = {};
    for (const [index, image] of images.entries()) {
      if (!isUsableCatalogImage(found.get(image.uploadId))) {
        errors[`images.${index}.uploadId`] = ["This image is no longer available. Remove it and choose another from the library."];
      }
    }
    if (Object.keys(errors).length > 0) throw new ValidationError(undefined, errors);
  }
}
