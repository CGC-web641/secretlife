import "server-only";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  addOns,
  categories,
  frameColours,
  frameSizes,
  productCategories,
  productColours,
  productImages,
  products,
  productSizes,
  uploads,
} from "@/server/db/schema";
import * as mock from "@/server/db/seed/data/catalog";
import { rupeesToCents, type CatalogRefs, type SeedContext } from "./types";

type IdMap = Map<string, string>;

export function required<T>(row: T | undefined, what: string): T {
  if (row === undefined) throw new Error(`seed: no row returned for ${what}`);
  return row;
}

async function seedSizes(ctx: SeedContext): Promise<IdMap> {
  const ids: IdMap = new Map();
  for (const [sort, s] of mock.frameSizes.entries()) {
    const values = {
      label: s.label, widthIn: s.widthIn.toFixed(2), heightIn: s.heightIn.toFixed(2),
      basePriceCents: rupeesToCents(s.basePrice), active: s.active, sort, updatedAt: ctx.clock.now(),
    };
    const [row] = await ctx.tx
      .insert(frameSizes)
      .values({ id: ctx.random.uuid(), createdAt: ctx.clock.now(), ...values })
      .onConflictDoUpdate({ target: frameSizes.label, set: values })
      .returning({ id: frameSizes.id });
    ids.set(s.id, required(row, `size ${s.label}`).id);
  }
  return ids;
}

async function seedColours(ctx: SeedContext): Promise<IdMap> {
  const ids: IdMap = new Map();
  for (const [sort, c] of mock.frameColours.entries()) {
    const values = { name: c.name, hex: c.hex, surchargeCents: rupeesToCents(c.surcharge), active: c.active, sort, updatedAt: ctx.clock.now() };
    const [row] = await ctx.tx
      .insert(frameColours)
      .values({ id: ctx.random.uuid(), createdAt: ctx.clock.now(), ...values })
      .onConflictDoUpdate({ target: frameColours.name, set: values })
      .returning({ id: frameColours.id });
    ids.set(c.id, required(row, `colour ${c.name}`).id);
  }
  return ids;
}

async function seedAddOns(ctx: SeedContext): Promise<CatalogRefs["addOns"]> {
  const refs = new Map<string, { id: string; priceCents: number }>();
  for (const [sort, a] of mock.addOns.entries()) {
    const values = { name: a.name, description: a.description, priceCents: rupeesToCents(a.price), active: a.active, sort, updatedAt: ctx.clock.now() };
    const [row] = await ctx.tx
      .insert(addOns)
      .values({ id: ctx.random.uuid(), code: a.id, createdAt: ctx.clock.now(), ...values })
      .onConflictDoUpdate({ target: addOns.code, set: values })
      .returning({ id: addOns.id });
    refs.set(a.name, { id: required(row, `add-on ${a.id}`).id, priceCents: values.priceCents });
  }
  return refs;
}

async function seedCategories(ctx: SeedContext): Promise<IdMap> {
  const ids: IdMap = new Map();
  for (const [sort, c] of mock.categories.entries()) {
    const values = {
      name: c.name, type: c.type, description: c.description, imageKey: c.image.replace(/^\//, ""),
      visible: c.visible, featured: c.featured, sort, updatedAt: ctx.clock.now(),
    };
    const [row] = await ctx.tx
      .insert(categories)
      .values({ id: ctx.random.uuid(), slug: c.slug, createdAt: ctx.clock.now(), ...values })
      .onConflictDoUpdate({ target: categories.slug, set: values })
      .returning({ id: categories.id });
    ids.set(c.id, required(row, `category ${c.slug}`).id);
  }
  return ids;
}

/** Placeholder product art from public/, recorded as a verified catalogue upload with its real size and hash. */
async function placeholderUpload(ctx: SeedContext, publicDir: string, path: string): Promise<string> {
  const bytes = await readFile(`${publicDir}${path}`);
  const now = ctx.clock.now();
  const [row] = await ctx.tx
    .insert(uploads)
    .values({
      id: ctx.random.uuid(), key: path.replace(/^\//, ""), purpose: "product_image", status: "verified",
      declaredType: "image/svg+xml", declaredBytes: bytes.length, mime: "image/svg+xml", bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"), ownerType: "admin", ownerRef: "seed",
      createdAt: now, verifiedAt: now,
    })
    .onConflictDoUpdate({ target: uploads.key, set: { verifiedAt: now } })
    .returning({ id: uploads.id });
  return required(row, `upload ${path}`).id;
}

interface ProductLinks {
  readonly sizes: IdMap;
  readonly colours: IdMap;
  readonly categories: IdMap;
  readonly publicDir: string;
}

function lookup(map: IdMap, key: string): string {
  return required(map.get(key), `mock reference ${key}`);
}

/** Replaces a product's categories, sizes, colours and images, so re-running the seed converges. */
async function linkProduct(ctx: SeedContext, productId: string, p: mock.Product, links: ProductLinks): Promise<void> {
  for (const table of [productCategories, productSizes, productColours, productImages]) {
    await ctx.tx.delete(table).where(eq(table.productId, productId));
  }
  for (const categoryId of p.categoryIds) {
    await ctx.tx.insert(productCategories).values({ productId, categoryId: lookup(links.categories, categoryId) });
  }
  for (const s of p.sizePrices) {
    await ctx.tx.insert(productSizes).values({ productId, sizeId: lookup(links.sizes, s.sizeId), priceCents: rupeesToCents(s.price) });
  }
  for (const colourId of p.colourIds) {
    await ctx.tx.insert(productColours).values({ productId, colourId: lookup(links.colours, colourId) });
  }
  for (const [sort, path] of p.images.entries()) {
    const uploadId = await placeholderUpload(ctx, links.publicDir, path);
    await ctx.tx.insert(productImages).values({ id: ctx.random.uuid(), productId, uploadId, alt: `${p.name}, example ${sort + 1}`, sort });
  }
}

async function upsertProduct(ctx: SeedContext, p: mock.Product, sort: number): Promise<string> {
  const values = {
    name: p.name, kind: p.kind === "wall-art" ? ("wall_art" as const) : ("personalised" as const),
    description: p.description, included: p.included, photoSlots: p.photoSlots, textFields: p.textFields,
    discountPct: p.discountPct ?? null, isNew: p.isNew, stockQuantity: p.stockQuantity ?? null, soldOut: p.soldOut ?? false, status: p.status, sort, updatedAt: ctx.clock.now(),
  };
  const [row] = await ctx.tx
    .insert(products)
    .values({ id: ctx.random.uuid(), slug: p.slug, createdAt: new Date(`${p.createdAt}T00:00:00+05:30`), ...values })
    .onConflictDoUpdate({ target: products.slug, set: values })
    .returning({ id: products.id, kind: products.kind });
  return required(row, `product ${p.slug}`).id;
}

/** Recreates the demo catalogue (server/db/seed/data). Idempotent: upserts by label, name, code or slug. */
export async function seedCatalog(ctx: SeedContext, publicDir: string): Promise<CatalogRefs> {
  const links: ProductLinks = {
    sizes: await seedSizes(ctx),
    colours: await seedColours(ctx),
    categories: await seedCategories(ctx),
    publicDir,
  };
  const addOnRefs = await seedAddOns(ctx);
  const productRefs = new Map<string, { id: string; slug: string; kind: "personalised" | "wall_art" }>();
  for (const [sort, p] of mock.products.entries()) {
    const id = await upsertProduct(ctx, p, sort);
    await linkProduct(ctx, id, p, links);
    productRefs.set(p.id, { id, slug: p.slug, kind: p.kind === "wall-art" ? "wall_art" : "personalised" });
  }
  const colourHex = new Map(mock.frameColours.map((c) => [c.name, c.hex]));
  return { products: productRefs, colourHex, addOns: addOnRefs };
}
