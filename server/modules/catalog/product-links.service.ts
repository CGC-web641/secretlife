import "server-only";
import type { Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { parseInput } from "@/server/lib/validation";
import { SetCategoriesInput, SetColoursInput, SetFrameTypesInput, SetImagesInput, SetSizesInput } from "@/shared/schemas/catalog";
import type { CatalogWrites } from "./catalog-writes";
import type { ProductLinks, ProductRepository } from "./ports";
import type { LinkChanges, ProductWriter } from "./product-writer";

export interface ProductLinksDeps {
  readonly audit: AuditLog;
  readonly writes: CatalogWrites;
  readonly writer: ProductWriter;
  readonly products: ProductRepository;
}

type LinkField = keyof LinkChanges;

const AUDIT_ACTION: Record<LinkField, string> = {
  images: "catalog.product.images_set",
  sizes: "catalog.product.sizes_set",
  colourIds: "catalog.product.colours_set",
  frameTypeIds: "catalog.product.frame_types_set",
  categoryIds: "catalog.product.categories_set",
};

/** A product's images, sizes and prices, colours, frame types and occasions. Owner only, audited with before/after. */
export class ProductLinksService {
  constructor(private readonly d: ProductLinksDeps) {}

  /** Sets the gallery (in order). Each upload must be a verified catalogue image. @throws ValidationError per image. */
  async setImages(rc: RequestContext, raw: unknown): Promise<void> {
    const { productId, images } = parseInput(SetImagesInput, raw);
    await this.replace(rc, { productId, field: "images", change: { images }, current: (links) => links.images.map(({ uploadId, alt }) => ({ uploadId, alt })) });
  }

  /** Sets the sizes offered and their selling prices (integer cents). */
  async setSizes(rc: RequestContext, raw: unknown): Promise<void> {
    const { productId, sizes } = parseInput(SetSizesInput, raw);
    await this.replace(rc, { productId, field: "sizes", change: { sizes }, current: (links) => links.sizes });
  }

  /** Sets the frame colours offered. */
  async setColours(rc: RequestContext, raw: unknown): Promise<void> {
    const { productId, colourIds } = parseInput(SetColoursInput, raw);
    await this.replace(rc, { productId, field: "colourIds", change: { colourIds }, current: (links) => links.colourIds });
  }

  /** Sets the frame types offered (their prices are set per size in "Sizes & Frames"). */
  async setFrameTypes(rc: RequestContext, raw: unknown): Promise<void> {
    const { productId, frameTypeIds } = parseInput(SetFrameTypesInput, raw);
    await this.replace(rc, { productId, field: "frameTypeIds", change: { frameTypeIds }, current: (links) => links.frameTypeIds });
  }

  /** Sets the occasions and collections the product appears in. */
  async setCategories(rc: RequestContext, raw: unknown): Promise<void> {
    const { productId, categoryIds } = parseInput(SetCategoriesInput, raw);
    await this.replace(rc, { productId, field: "categoryIds", change: { categoryIds }, current: (links) => links.categoryIds });
  }

  private async replace(
    rc: RequestContext,
    { productId, field, change, current }: { readonly productId: string; readonly field: LinkField; readonly change: LinkChanges; readonly current: (links: ProductLinks) => unknown },
  ): Promise<void> {
    await this.d.writes.run(rc, async (tx: Tx) => {
      const product = await this.d.writer.existing(tx, productId);
      const before = current(await this.d.products.links(tx, productId));
      const categoriesBefore = await this.d.writer.categorySlugs(tx, productId);
      await this.d.writer.writeLinks(tx, productId, change);
      await this.d.audit.record(tx, rc, {
        action: AUDIT_ACTION[field], entityType: "product", entityId: productId, details: { before, after: change[field] },
      });
      const categoriesAfter = await this.d.writer.categorySlugs(tx, productId);
      return { result: undefined, change: this.d.writer.change([product.slug], [...categoriesBefore, ...categoriesAfter]) };
    });
  }
}
