import { asc } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { auditLog, slugRedirects } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { Actor, RequestContext } from "@/server/domain/request-context";
import type { AdminCategoryDto, AdminProductDto } from "@/shared/catalog";
import type { CreateCategoryInput, ProductDetailsInput, UpdateCategoryInput, SaveFrameColourInput, SaveFrameSizeInput, SaveFrameTypeInput, SaveProductInput } from "@/shared/schemas/catalog";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

export const LONG_DESCRIPTION =
  "Send us your favourite photo and our designers retouch it, print it on premium matte paper and frame it by hand for you.";

export const NOW = "2026-12-10T08:00:00.000Z";

/** The editable details of an admin product, as the form sends them back. */
export function detailsOf(p: AdminProductDto): ProductDetailsInput {
  return {
    name: p.name, slug: p.slug, kind: p.kind, description: p.description, included: [...p.included], photoSlots: p.photoSlots,
    textFields: [...p.textFields], isNew: p.isNew, discountPct: p.discountPct, discountEndsAt: p.discountEndsAt, stockQuantity: p.stockQuantity, soldOut: p.soldOut, seoTitle: p.seoTitle, seoDescription: p.seoDescription,
  };
}

/** The editable fields of an admin category, as the form sends them back. */
export function categoryFieldsOf(c: AdminCategoryDto): UpdateCategoryInput {
  return {
    id: c.id, name: c.name, slug: c.slug, type: c.type, description: c.description, intro: c.intro, outro: c.outro,
    seoTitle: c.seoTitle, seoDescription: c.seoDescription, visible: c.visible, featured: c.featured,
  };
}

export interface CatalogHarness {
  readonly c: TestContainer;
  readonly f: Factories;
  readonly owner: RequestContext;
  readonly designer: RequestContext;
  readonly anonymous: RequestContext;
  rc(actor: Actor): RequestContext;
  size(overrides?: Partial<SaveFrameSizeInput>): Promise<string>;
  colour(overrides?: Partial<SaveFrameColourInput>): Promise<string>;
  /** A frame type priced at the given sizes. */
  frameType(prices: SaveFrameTypeInput["prices"], overrides?: Partial<SaveFrameTypeInput>): Promise<string>;
  /** A verified product image upload (or any purpose/status via overrides). */
  image(overrides?: { purpose?: "product_image" | "photo" | "category_image"; status?: "verified" | "pending" | "deleted" | "rejected" }): Promise<string>;
  category(overrides?: Partial<CreateCategoryInput>): Promise<{ id: string; slug: string }>;
  /** A complete product (image, size, colour, long description), active unless `status` says otherwise. */
  product(overrides?: Partial<Omit<SaveProductInput, "details">> & { details?: Partial<SaveProductInput["details"]> }): Promise<{ id: string; slug: string }>;
  /** Audit rows (order within one clock tick is not guaranteed). */
  auditRows(): Promise<{ action: string; entityId: string | null; details: unknown }[]>;
  /** The product as the admin list returns it. */
  adminProduct(id: string): Promise<AdminProductDto>;
  adminCategory(id: string): Promise<AdminCategoryDto>;
  redirects(): Promise<{ entity: string; oldSlug: string; newSlug: string }[]>;
}

let counter = 0;
const next = (prefix: string): string => `${prefix}-${++counter}`;

export async function createCatalogHarness(db: Db): Promise<CatalogHarness> {
  const c = createTestContainer(db, { now: NOW });
  const f = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const ownerRow = await f.makeAdmin({ role: "owner" });
  const designerRow = await f.makeAdmin({ role: "designer" });
  const rc = (actor: Actor): RequestContext => testRequestContext(actor);
  const owner = rc({ type: "admin", id: ownerRow.id as AdminUserId, role: "owner" });
  const designer = rc({ type: "admin", id: designerRow.id as AdminUserId, role: "designer" });

  const h: CatalogHarness = {
    c, f, owner, designer, rc,
    anonymous: rc({ type: "anonymous" }),
    size: async (o = {}) =>
      (await c.settings.options.saveSize(owner, { label: next("Size"), widthIn: 12, heightIn: 16, basePriceCents: 549_000, ...o })).id,
    colour: async (o = {}) => (await c.settings.options.saveColour(owner, { name: next("Colour"), hex: "#1d1d1d", surchargeCents: 0, ...o })).id,
    frameType: async (prices, o = {}) => (await c.settings.options.saveFrameType(owner, { name: next("Frame"), prices, ...o })).id,
    image: async (o = {}) => (await f.makeUpload({ purpose: o.purpose ?? "product_image", status: o.status ?? "verified", key: `catalog/${next("image")}.jpg`, ...(o.status === "rejected" ? { rejectReason: "bad" } : {}) })).id,
    category: async (o = {}) => {
      const slug = o.slug ?? next("occasion");
      return c.catalog.categories.create(owner, { name: "Birthday", slug, type: "occasion", description: "Frames for birthdays.", ...o });
    },
    product: async (o = {}) => {
      const { details = {}, ...rest } = o;
      const sizes = rest.sizes ?? [{ sizeId: await h.size(), priceCents: 549_000 }];
      const colourIds = rest.colourIds ?? [await h.colour()];
      const images = rest.images ?? [{ uploadId: await h.image(), alt: "A frame on a wall" }];
      const saved = await c.catalog.products.save(owner, {
        status: "active",
        ...rest,
        sizes, colourIds, images,
        details: { name: "Classic Photo Frame", slug: next("frame"), kind: "personalised", description: LONG_DESCRIPTION, photoSlots: 1, ...details },
      });
      return { id: saved.id, slug: saved.slug };
    },
    auditRows: async () =>
      (await db.select({ action: auditLog.action, entityId: auditLog.entityId, details: auditLog.details }).from(auditLog).orderBy(asc(auditLog.occurredAt))),
    adminProduct: async (id) => {
      const found = (await c.catalog.products.list(owner)).find((p) => p.id === id);
      if (!found) throw new Error(`no product ${id}`);
      return found;
    },
    adminCategory: async (id) => {
      const found = (await c.catalog.categories.list(owner)).find((x) => x.id === id);
      if (!found) throw new Error(`no category ${id}`);
      return found;
    },
    redirects: async () => db.select({ entity: slugRedirects.entity, oldSlug: slugRedirects.oldSlug, newSlug: slugRedirects.newSlug }).from(slugRedirects).orderBy(asc(slugRedirects.oldSlug)),
  };
  return h;
}
