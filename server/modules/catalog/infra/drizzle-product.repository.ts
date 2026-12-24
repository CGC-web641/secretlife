import "server-only";
import { and, asc, desc, eq, inArray, max, ne } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { categories, productCategories, productColours, productFrameTypes, productImages, products, productSizes, uploads } from "@/server/db/schema";
import { isForeignKeyViolation } from "@/server/lib/pg-errors";
import type { ProductLinks, ProductRecord, ProductRepository } from "../ports";
import { toProductRecord } from "./rows";

/** Replaces a product's links inside a savepoint; a missing referenced row gives `false`. */
async function replace(tx: Tx, work: (sp: Tx) => Promise<void>): Promise<boolean> {
  try {
    await tx.transaction(work);
    return true;
  } catch (error) {
    if (isForeignKeyViolation(error)) return false;
    throw error;
  }
}

export class DrizzleProductRepository implements ProductRepository {
  async listAll(db: DbOrTx): Promise<(ProductRecord & ProductLinks)[]> {
    const rows = await db.select().from(products).orderBy(asc(products.sort), desc(products.createdAt));
    const links = await this.linksFor(db, rows.map((r) => r.id));
    return rows.map((r) => ({ ...toProductRecord(r), ...(links.get(r.id) ?? EMPTY_LINKS) }));
  }

  async find(tx: Tx, id: string): Promise<ProductRecord | null> {
    // Saving writes the whole row: the lock keeps an order from changing the stock in between.
    const [row] = await tx.select().from(products).where(eq(products.id, id)).for("update");
    return row ? toProductRecord(row) : null;
  }

  async slugTaken(db: DbOrTx, slug: string, exceptId: string | null): Promise<boolean> {
    const [row] = await db.select({ id: products.id }).from(products)
      .where(exceptId ? and(eq(products.slug, slug), ne(products.id, exceptId)) : eq(products.slug, slug));
    return row !== undefined;
  }

  async nextSort(tx: Tx): Promise<number> {
    const [row] = await tx.select({ value: max(products.sort) }).from(products);
    return (row?.value ?? -1) + 1;
  }

  async save(tx: Tx, r: ProductRecord): Promise<void> {
    const { id, createdAt, ...fields } = r;
    const values = { ...fields, included: [...fields.included], textFields: [...fields.textFields] };
    await tx.insert(products).values({ id, createdAt, ...values }).onConflictDoUpdate({ target: products.id, set: values });
  }

  async links(db: DbOrTx, productId: string): Promise<ProductLinks> {
    return (await this.linksFor(db, [productId])).get(productId) ?? EMPTY_LINKS;
  }

  async categorySlugs(db: DbOrTx, productId: string): Promise<string[]> {
    const rows = await db.select({ slug: categories.slug }).from(productCategories)
      .innerJoin(categories, eq(categories.id, productCategories.categoryId)).where(eq(productCategories.productId, productId));
    return rows.map((r) => r.slug);
  }

  replaceCategories(tx: Tx, productId: string, categoryIds: readonly string[]): Promise<boolean> {
    return replace(tx, async (sp) => {
      await sp.delete(productCategories).where(eq(productCategories.productId, productId));
      if (categoryIds.length > 0) await sp.insert(productCategories).values(categoryIds.map((categoryId) => ({ productId, categoryId })));
    });
  }

  replaceSizes(tx: Tx, productId: string, sizes: ProductLinks["sizes"]): Promise<boolean> {
    return replace(tx, async (sp) => {
      await sp.delete(productSizes).where(eq(productSizes.productId, productId));
      if (sizes.length > 0) await sp.insert(productSizes).values(sizes.map((s) => ({ productId, sizeId: s.sizeId, priceCents: s.priceCents })));
    });
  }

  replaceColours(tx: Tx, productId: string, colourIds: readonly string[]): Promise<boolean> {
    return replace(tx, async (sp) => {
      await sp.delete(productColours).where(eq(productColours.productId, productId));
      if (colourIds.length > 0) await sp.insert(productColours).values(colourIds.map((colourId) => ({ productId, colourId })));
    });
  }

  replaceFrameTypes(tx: Tx, productId: string, frameTypeIds: readonly string[]): Promise<boolean> {
    return replace(tx, async (sp) => {
      await sp.delete(productFrameTypes).where(eq(productFrameTypes.productId, productId));
      if (frameTypeIds.length > 0) await sp.insert(productFrameTypes).values(frameTypeIds.map((frameTypeId) => ({ productId, frameTypeId })));
    });
  }

  replaceImages(tx: Tx, productId: string, images: readonly { readonly id: string; readonly uploadId: string; readonly alt: string }[]): Promise<boolean> {
    return replace(tx, async (sp) => {
      await sp.delete(productImages).where(eq(productImages.productId, productId));
      if (images.length > 0) {
        await sp.insert(productImages).values(images.map((image, sort) => ({ id: image.id, productId, uploadId: image.uploadId, alt: image.alt, sort })));
      }
    });
  }

  private async linksFor(db: DbOrTx, ids: readonly string[]): Promise<Map<string, ProductLinks>> {
    const out = new Map<string, { categoryIds: string[]; sizes: { sizeId: string; priceCents: number }[]; colourIds: string[]; frameTypeIds: string[]; images: { uploadId: string; alt: string; key: string }[] }>();
    if (ids.length === 0) return out;
    const entry = (id: string) => {
      let value = out.get(id);
      if (!value) out.set(id, (value = { categoryIds: [], sizes: [], colourIds: [], frameTypeIds: [], images: [] }));
      return value;
    };
    const list = [...ids];
    const [cats, sizes, colours, frameTypes, images] = await Promise.all([
      db.select().from(productCategories).where(inArray(productCategories.productId, list)),
      db.select().from(productSizes).where(inArray(productSizes.productId, list)),
      db.select().from(productColours).where(inArray(productColours.productId, list)),
      db.select().from(productFrameTypes).where(inArray(productFrameTypes.productId, list)),
      db.select({ productId: productImages.productId, uploadId: productImages.uploadId, alt: productImages.alt, key: uploads.key })
        .from(productImages).innerJoin(uploads, eq(uploads.id, productImages.uploadId))
        .where(inArray(productImages.productId, list)).orderBy(asc(productImages.sort), asc(productImages.id)),
    ]);
    for (const c of cats) entry(c.productId).categoryIds.push(c.categoryId);
    for (const s of sizes) entry(s.productId).sizes.push({ sizeId: s.sizeId, priceCents: s.priceCents });
    for (const c of colours) entry(c.productId).colourIds.push(c.colourId);
    for (const f of frameTypes) entry(f.productId).frameTypeIds.push(f.frameTypeId);
    for (const i of images) entry(i.productId).images.push({ uploadId: i.uploadId, alt: i.alt, key: i.key });
    return out;
  }
}

const EMPTY_LINKS: ProductLinks = { categoryIds: [], sizes: [], colourIds: [], frameTypeIds: [], images: [] };
