import "server-only";
import type { Random } from "@/server/adapters/random";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import type { PublicAssetUrls } from "@/server/lib/public-asset-url";
import { parseInput } from "@/server/lib/validation";
import type { AdminCategoryDto } from "@/shared/catalog";
import { CreateCategoryInput, IdInput, ReorderInput, SetFeaturedInput, SetVisibilityInput, UpdateCategoryInput } from "@/shared/schemas/catalog";
import type { CatalogWrites, SlugHistory } from "./catalog-writes";
import { categoryChange } from "./domain/cache-changes";
import type { CatalogImageSource, CategoryRecord, CategoryRepository } from "./ports";

export interface CategoryAdminDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly writes: CatalogWrites;
  readonly slugs: SlugHistory;
  readonly categories: CategoryRepository;
  readonly images: CatalogImageSource;
  readonly assets: PublicAssetUrls;
}

type CategoryFields = Omit<CategoryRecord, "id" | "sort" | "imageKey">;
const SLUG_TAKEN = { slug: ["Another category already uses this URL handle."] };
const COVER_PURPOSES = new Set(["product_image", "category_image"]);

/** Occasions and collections in the admin panel. Owner writes; designers read. */
export class CategoryAdminService {
  constructor(private readonly d: CategoryAdminDeps) {}

  /** Every category with its product count, in display order. Owner and designer. */
  async list(rc: RequestContext): Promise<AdminCategoryDto[]> {
    await this.d.writes.requireReader(rc);
    return (await this.d.categories.listWithCounts(this.d.db)).map((c) => ({
      id: c.id, slug: c.slug, name: c.name, type: c.type, description: c.description, intro: c.intro, outro: c.outro,
      seoTitle: c.seoTitle, seoDescription: c.seoDescription, imageUrl: c.imageKey ? this.d.assets.url(c.imageKey) : null,
      featured: c.featured, visible: c.visible, sort: c.sort, productCount: c.productCount,
    }));
  }

  /** Adds a category at the end of the list. Owner only. @throws ValidationError (slug taken, bad cover). */
  async create(rc: RequestContext, raw: unknown): Promise<{ readonly id: string; readonly slug: string }> {
    const { imageUploadId, ...fields } = parseInput(CreateCategoryInput, raw);
    return this.d.writes.run(rc, async (tx) => {
      if (await this.d.categories.slugTaken(tx, fields.slug, null)) throw new ValidationError(undefined, SLUG_TAKEN);
      const record: CategoryRecord = {
        ...this.normalise(fields), id: this.d.random.uuid(), sort: await this.d.categories.nextSort(tx), imageKey: await this.coverKey(tx, imageUploadId),
      };
      await this.d.categories.save(tx, record, this.d.clock.now());
      await this.d.audit.record(tx, rc, { action: "catalog.category.created", entityType: "category", entityId: record.id, details: { after: record } });
      return { result: { id: record.id, slug: record.slug }, change: categoryChange([record.slug]) };
    });
  }

  /**
   * Edits a category. Renaming the slug of a visible category leaves a 308 redirect from the old URL.
   * Owner only. @throws NotFoundError, ValidationError.
   */
  async update(rc: RequestContext, raw: unknown): Promise<{ readonly id: string; readonly slug: string; readonly redirectedFrom: string | null }> {
    const { id, imageUploadId, ...fields } = parseInput(UpdateCategoryInput, raw);
    return this.d.writes.run(rc, async (tx) => {
      const before = await this.existing(tx, id);
      if (await this.d.categories.slugTaken(tx, fields.slug, id)) throw new ValidationError(undefined, SLUG_TAKEN);
      const imageKey = imageUploadId ? await this.coverKey(tx, imageUploadId) : before.imageKey;
      const after: CategoryRecord = { ...before, ...this.normalise(fields), imageKey };
      await this.d.categories.save(tx, after, this.d.clock.now());
      const redirected = await this.d.slugs.move(tx, "category", { from: before.slug, to: after.slug, live: before.visible });
      await this.d.audit.record(tx, rc, { action: "catalog.category.updated", entityType: "category", entityId: id, details: { before, after } });
      return {
        result: { id, slug: after.slug, redirectedFrom: redirected ? before.slug : null },
        change: categoryChange([before.slug, after.slug]),
      };
    });
  }

  /** Sets the display order. `ids` must list every category exactly once. Owner only. */
  async reorder(rc: RequestContext, raw: unknown): Promise<void> {
    const { ids } = parseInput(ReorderInput, raw);
    await this.d.writes.run(rc, async (tx) => {
      const all = await this.d.categories.allIds(tx);
      if (all.length !== ids.length || !all.every((id) => ids.includes(id))) {
        throw new ValidationError("The list changed while you were sorting it. Refresh and try again.");
      }
      await this.d.categories.setSorts(tx, ids, this.d.clock.now());
      await this.d.audit.record(tx, rc, { action: "catalog.category.reordered", entityType: "category", details: { order: ids } });
      return { result: undefined, change: categoryChange([]) };
    });
  }

  /** Shows or hides a category. Hiding also takes it off the home page. Owner only. */
  async setVisibility(rc: RequestContext, raw: unknown): Promise<void> {
    const { id, visible } = parseInput(SetVisibilityInput, raw);
    await this.patch(rc, id, "catalog.category.visibility_changed", (c) => ({ ...c, visible, featured: visible ? c.featured : false }));
  }

  /** Features a visible category on the home page ("Shop by Occasion"). Owner only. @throws ValidationError when hidden. */
  async setFeatured(rc: RequestContext, raw: unknown): Promise<void> {
    const { id, featured } = parseInput(SetFeaturedInput, raw);
    await this.patch(rc, id, "catalog.category.featured_changed", (c) => {
      if (featured && !c.visible) throw new ValidationError("Show the category in the store before featuring it.");
      return { ...c, featured };
    });
  }

  /** Deletes an empty category. Owner only. @throws ConflictError (409) with the product count. */
  async delete(rc: RequestContext, raw: unknown): Promise<void> {
    const { id } = parseInput(IdInput, raw);
    await this.d.writes.run(rc, async (tx) => {
      const before = await this.existing(tx, id);
      const count = await this.d.categories.countProducts(tx, id);
      if (count > 0) throw new ConflictError(`${before.name} has ${count} product${count === 1 ? "" : "s"}. Move or remove ${count === 1 ? "it" : "them"} first.`);
      await this.d.categories.delete(tx, id);
      await this.d.audit.record(tx, rc, { action: "catalog.category.deleted", entityType: "category", entityId: id, details: { before } });
      return { result: undefined, change: categoryChange([before.slug]) };
    });
  }

  private async patch(rc: RequestContext, id: string, action: string, apply: (c: CategoryRecord) => CategoryRecord): Promise<void> {
    await this.d.writes.run(rc, async (tx) => {
      const before = await this.existing(tx, id);
      const after = apply(before);
      await this.d.categories.save(tx, after, this.d.clock.now());
      await this.d.audit.record(tx, rc, { action, entityType: "category", entityId: id, details: { before: pick(before), after: pick(after) } });
      return { result: undefined, change: categoryChange([before.slug]) };
    });
  }

  private async existing(tx: Tx, id: string): Promise<CategoryRecord> {
    const category = await this.d.categories.find(tx, id);
    if (!category) throw new NotFoundError();
    return category;
  }

  /** The storage key of a verified catalogue image, or null for no cover. */
  private async coverKey(tx: Tx, uploadId: string | null): Promise<string | null> {
    if (!uploadId) return null;
    const [upload] = await this.d.images.findMany(tx, [uploadId]);
    if (!upload || upload.status !== "verified" || !COVER_PURPOSES.has(upload.purpose)) {
      throw new ValidationError(undefined, { imageUploadId: ["Choose a verified catalogue image."] });
    }
    return upload.key;
  }

  private normalise(f: CategoryFields): CategoryFields {
    const blank = (v: string | null): string | null => (v && v.trim() !== "" ? v : null);
    return { ...f, intro: blank(f.intro), outro: blank(f.outro), seoTitle: blank(f.seoTitle), seoDescription: blank(f.seoDescription), featured: f.visible && f.featured };
  }
}

const pick = (c: CategoryRecord): { readonly visible: boolean; readonly featured: boolean } => ({ visible: c.visible, featured: c.featured });
