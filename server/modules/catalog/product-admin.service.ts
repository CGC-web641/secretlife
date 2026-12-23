import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import type { PublicAssetUrls } from "@/server/lib/public-asset-url";
import { parseInput } from "@/server/lib/validation";
import type { AdminProductDto, ImageLibraryItemDto, ProductSaveResultDto } from "@/shared/catalog";
import { IdInput, ProductDetailsInput, SaveProductInput, SetStatusInput, UpdateProductInput, type ProductDetails, type SaveProductData } from "@/shared/schemas/catalog";
import type { CatalogWrites } from "./catalog-writes";
import type { CatalogImageSource, ProductLinks, ProductRecord, ProductRepository } from "./ports";
import type { ProductWriter } from "./product-writer";

export interface ProductAdminDeps {
  readonly db: DbOrTx;
  readonly audit: AuditLog;
  readonly writes: CatalogWrites;
  readonly writer: ProductWriter;
  readonly products: ProductRepository;
  readonly images: CatalogImageSource;
  readonly assets: PublicAssetUrls;
}

const LIBRARY_LIMIT = 200;
const COPY_SUFFIX = "-copy";

const audited = (p: ProductRecord): Omit<ProductRecord, "createdAt" | "updatedAt" | "discountEndsAt"> & { readonly discountEndsAt: string | null } => {
  const { createdAt: _c, updatedAt: _u, discountEndsAt, ...rest } = p;
  return { ...rest, discountEndsAt: discountEndsAt?.toISOString() ?? null };
};

/** An untouched quantity stays as orders left it; a number the owner typed is a new count and wins. */
function detailsToSave({ details, stockQuantityWas }: SaveProductData, before: ProductRecord | null): ProductDetails {
  const untouched = before?.kind === details.kind && stockQuantityWas !== undefined && details.stockQuantity === stockQuantityWas;
  return before && untouched ? { ...details, stockQuantity: before.stockQuantity } : details;
}

/** Products in the admin panel: details, status, duplicate and the form's one-step save. Owner writes; designers read. */
export class ProductAdminService {
  constructor(private readonly d: ProductAdminDeps) {}

  /** Every product (drafts and archived too) with its links. Owner and designer. */
  async list(rc: RequestContext): Promise<AdminProductDto[]> {
    await this.d.writes.requireReader(rc);
    return (await this.d.products.listAll(this.d.db)).map((p) => this.toDto(p));
  }

  /** Verified catalogue images to choose from. Owner and designer. */
  async imageLibrary(rc: RequestContext): Promise<ImageLibraryItemDto[]> {
    await this.d.writes.requireReader(rc);
    return (await this.d.images.library(this.d.db, LIBRARY_LIMIT)).map((u) => ({ uploadId: u.id, url: this.d.assets.url(u.key), name: u.originalName ?? u.key.split("/").at(-1) ?? u.key }));
  }

  /** Creates a draft. Owner only. @throws ValidationError (slug taken, invalid details). */
  async create(rc: RequestContext, raw: unknown): Promise<ProductSaveResultDto> {
    const details = parseInput(ProductDetailsInput, raw);
    return this.d.writes.run(rc, async (tx) => {
      const { after } = await this.d.writer.writeDetails(tx, null, details);
      await this.d.audit.record(tx, rc, { action: "catalog.product.created", entityType: "product", entityId: after.id, details: { after: audited(after) } });
      return { result: { id: after.id, slug: after.slug, status: after.status, redirectedFrom: null }, change: this.d.writer.change([after.slug], []) };
    });
  }

  /** Edits details. An active product's slug change leaves a 308 redirect. Owner only. @throws NotFoundError, ValidationError. */
  async update(rc: RequestContext, raw: unknown): Promise<ProductSaveResultDto> {
    const { id, details } = parseInput(UpdateProductInput, raw);
    return this.d.writes.run(rc, async (tx) => {
      const before = await this.d.writer.existing(tx, id);
      const { after, redirectedFrom } = await this.d.writer.writeDetails(tx, before, details);
      await this.d.audit.record(tx, rc, { action: "catalog.product.updated", entityType: "product", entityId: id, details: { before: audited(before), after: audited(after) } });
      const result = { id, slug: after.slug, status: after.status, redirectedFrom };
      return { result, change: this.d.writer.change([before.slug, after.slug], await this.d.writer.categorySlugs(tx, id)) };
    });
  }

  /**
   * Publishes, unpublishes or archives. Publishing needs an image, a size, a colour, an 80+ character
   * description and (personalised) photo slots. Owner only. @throws ValidationError with field errors.
   */
  async setStatus(rc: RequestContext, raw: unknown): Promise<void> {
    const { id, status } = parseInput(SetStatusInput, raw);
    await this.d.writes.run(rc, async (tx) => {
      const before = await this.d.writer.existing(tx, id);
      const after = await this.d.writer.writeStatus(tx, before, status);
      await this.d.audit.record(tx, rc, { action: "catalog.product.status_changed", entityType: "product", entityId: id, details: { before: before.status, after: after.status } });
      return { result: undefined, change: this.d.writer.change([after.slug], await this.d.writer.categorySlugs(tx, id)) };
    });
  }

  /** Archives a product: its page then redirects to its collection. Owner only. */
  async archive(rc: RequestContext, raw: unknown): Promise<void> {
    const { id } = parseInput(IdInput, raw);
    await this.setStatus(rc, { id, status: "archived" });
  }

  /** Copies a product (details and links, not its stock) as a new draft with a free "-copy" slug. Owner only. */
  async duplicate(rc: RequestContext, raw: unknown): Promise<{ readonly id: string; readonly slug: string }> {
    const { id } = parseInput(IdInput, raw);
    return this.d.writes.run(rc, async (tx) => {
      const source = await this.d.writer.existing(tx, id);
      const links = await this.d.products.links(tx, id);
      const slug = await this.freeSlug(tx, source.slug);
      const name = `${source.name.slice(0, 73)} (copy)`;
      const details = parseInput(ProductDetailsInput, {
        name, slug, kind: source.kind, description: source.description, included: [...source.included], photoSlots: source.photoSlots,
        textFields: [...source.textFields], isNew: source.isNew, discountPct: source.discountPct,
        discountEndsAt: source.discountEndsAt?.toISOString() ?? null, seoTitle: source.seoTitle, seoDescription: source.seoDescription,
      });
      const { after } = await this.d.writer.writeDetails(tx, null, details);
      await this.d.writer.writeLinks(tx, after.id, { ...links, images: links.images.map(({ uploadId, alt }) => ({ uploadId, alt })) });
      await this.d.audit.record(tx, rc, { action: "catalog.product.duplicated", entityType: "product", entityId: after.id, details: { from: id } });
      return { result: { id: after.id, slug: after.slug }, change: this.d.writer.change([after.slug], []) };
    });
  }

  /**
   * The product form's save: details, subcategories, sizes, colours, frame types, images and the wanted status, all
   * in one transaction (nothing changes if publishing fails). Owner only.
   * @throws NotFoundError, ValidationError (field errors, keyed like the input).
   */
  async save(rc: RequestContext, raw: unknown): Promise<ProductSaveResultDto> {
    const input = parseInput(SaveProductInput, raw);
    return this.d.writes.run(rc, async (tx) => {
      const before = input.id ? await this.d.writer.existing(tx, input.id) : null;
      const categoriesBefore = before ? await this.d.writer.categorySlugs(tx, before.id) : [];
      const { after, redirectedFrom } = await this.d.writer.writeDetails(tx, before, detailsToSave(input, before));
      await this.d.writer.writeLinks(tx, after.id, input);
      const saved = await this.d.writer.writeStatus(tx, after, input.status);
      await this.d.audit.record(tx, rc, {
        action: before ? "catalog.product.updated" : "catalog.product.created", entityType: "product", entityId: saved.id,
        details: { before: before ? audited(before) : null, after: audited(saved), links: { categoryIds: input.categoryIds, sizes: input.sizes, colourIds: input.colourIds, frameTypeIds: input.frameTypeIds, images: input.images.length } },
      });
      const categoriesAfter = await this.d.writer.categorySlugs(tx, saved.id);
      return {
        result: { id: saved.id, slug: saved.slug, status: saved.status, redirectedFrom },
        change: this.d.writer.change(before ? [before.slug, saved.slug] : [saved.slug], [...categoriesBefore, ...categoriesAfter]),
      };
    });
  }

  private async freeSlug(tx: Tx, slug: string): Promise<string> {
    const base = `${slug.slice(0, 80 - COPY_SUFFIX.length - 4)}${COPY_SUFFIX}`;
    for (let n = 1; ; n++) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      if (!(await this.d.products.slugTaken(tx, candidate, null))) return candidate;
    }
  }

  private toDto(p: ProductRecord & ProductLinks): AdminProductDto {
    return {
      id: p.id, slug: p.slug, name: p.name, kind: p.kind, status: p.status, description: p.description, included: p.included,
      photoSlots: p.photoSlots, textFields: p.textFields, isNew: p.isNew, discountPct: p.discountPct,
      discountEndsAt: p.discountEndsAt?.toISOString() ?? null, stockQuantity: p.stockQuantity, soldOut: p.soldOut, seoTitle: p.seoTitle, seoDescription: p.seoDescription,
      categoryIds: p.categoryIds, sizes: p.sizes, colourIds: p.colourIds, frameTypeIds: p.frameTypeIds,
      images: p.images.map((i) => ({ uploadId: i.uploadId, alt: i.alt, url: this.d.assets.url(i.key) })),
      createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(),
    };
  }
}
