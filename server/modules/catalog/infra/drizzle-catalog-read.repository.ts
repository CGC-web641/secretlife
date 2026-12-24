import "server-only";
import { and, asc, eq, inArray, min } from "drizzle-orm";
import { frameTypeRangeAt, offeredFrameTypes } from "@/shared/catalog";
import type { DbOrTx } from "@/server/db/client";
import {
  categories,
  frameColours,
  frameSizes,
  frameTypePrices,
  frameTypes,
  productCategories,
  productColours,
  productFrameTypes,
  productImages,
  products,
  productSizes,
  slugRedirects,
  uploads,
} from "@/server/db/schema";
import type { CatalogReadRepository, CategoryRecord, ImageRef, ProductCardRecord, ProductDetailRecord, ProductRecord, SlugEntity } from "../ports";
import { isSoldOut } from "../domain/stock";
import { toCategoryRecord, toProductRecord } from "./rows";

function groupBy<T, V>(rows: readonly T[], key: (row: T) => string, value: (row: T) => V): Map<string, V[]> {
  const out = new Map<string, V[]>();
  for (const row of rows) {
    const list = out.get(key(row)) ?? [];
    list.push(value(row));
    out.set(key(row), list);
  }
  return out;
}

export class DrizzleCatalogReadRepository implements CatalogReadRepository {
  async visibleCategoryDates(db: DbOrTx): Promise<{ readonly slug: string; readonly updatedAt: Date }[]> {
    return db.select({ slug: categories.slug, updatedAt: categories.updatedAt }).from(categories).where(eq(categories.visible, true)).orderBy(asc(categories.sort), asc(categories.name));
  }

  async listVisibleCategories(db: DbOrTx): Promise<CategoryRecord[]> {
    const rows = await db.select().from(categories).where(eq(categories.visible, true)).orderBy(asc(categories.sort), asc(categories.name));
    return rows.map(toCategoryRecord);
  }

  async findCategoryBySlug(db: DbOrTx, slug: string): Promise<CategoryRecord | null> {
    const [row] = await db.select().from(categories).where(eq(categories.slug, slug));
    return row ? toCategoryRecord(row) : null;
  }

  async activeProductCards(db: DbOrTx): Promise<ProductCardRecord[]> {
    const rows = await db.select().from(products).where(eq(products.status, "active")).orderBy(asc(products.sort), asc(products.id));
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return [];
    const [images, cats, prices, surcharges] = await Promise.all([
      this.images(db, ids), this.visibleCategoryIds(db, ids), this.fromPrices(db, ids), this.minSurcharges(db, ids),
    ]);
    return rows.map((r) => ({
      id: r.id, slug: r.slug, name: r.name, kind: r.kind, photoSlots: r.photoSlots, isNew: r.isNew,
      discountPct: r.discountPct, discountEndsAt: r.discountEndsAt, soldOut: isSoldOut(r), sort: r.sort, createdAt: r.createdAt,
      images: (images.get(r.id) ?? []).slice(0, 2),
      categoryIds: cats.get(r.id) ?? [],
      fromPriceCents: prices.get(r.id) ?? null,
      minSurchargeCents: surcharges.get(r.id) ?? null,
    }));
  }

  async findProductBySlug(db: DbOrTx, slug: string): Promise<ProductRecord | null> {
    const [row] = await db.select().from(products).where(eq(products.slug, slug));
    return row ? toProductRecord(row) : null;
  }

  async productDetail(db: DbOrTx, productId: string): Promise<ProductDetailRecord> {
    const [images, cats, sizes, colours, linkedTypes] = await Promise.all([
      this.images(db, [productId]),
      db.select({ id: categories.id, slug: categories.slug, name: categories.name }).from(productCategories)
        .innerJoin(categories, eq(categories.id, productCategories.categoryId))
        .where(and(eq(productCategories.productId, productId), eq(categories.visible, true)))
        .orderBy(asc(categories.sort), asc(categories.name)),
      db.select({ id: frameSizes.id, label: frameSizes.label, widthIn: frameSizes.widthIn, heightIn: frameSizes.heightIn, priceCents: productSizes.priceCents })
        .from(productSizes).innerJoin(frameSizes, eq(frameSizes.id, productSizes.sizeId))
        .where(and(eq(productSizes.productId, productId), eq(frameSizes.active, true)))
        .orderBy(asc(frameSizes.sort), asc(frameSizes.label)),
      db.select({ id: frameColours.id, name: frameColours.name, hex: frameColours.hex, surchargeCents: frameColours.surchargeCents })
        .from(productColours).innerJoin(frameColours, eq(frameColours.id, productColours.colourId))
        .where(and(eq(productColours.productId, productId), eq(frameColours.active, true)))
        .orderBy(asc(frameColours.sort), asc(frameColours.name)),
      this.linkedFrameTypes(db, [productId]),
    ]);
    return {
      images: images.get(productId) ?? [],
      categories: cats,
      sizes: sizes.map((s) => ({ ...s, widthIn: Number(s.widthIn), heightIn: Number(s.heightIn) })),
      colours,
      frameTypes: linkedTypes.get(productId) ?? [],
    };
  }

  async firstVisibleCategorySlug(db: DbOrTx, productId: string): Promise<string | null> {
    const [row] = await db.select({ slug: categories.slug }).from(productCategories)
      .innerJoin(categories, eq(categories.id, productCategories.categoryId))
      .where(and(eq(productCategories.productId, productId), eq(categories.visible, true)))
      .orderBy(asc(categories.sort), asc(categories.name))
      .limit(1);
    return row?.slug ?? null;
  }

  async findRedirect(db: DbOrTx, entity: SlugEntity, oldSlug: string): Promise<string | null> {
    const [row] = await db.select({ newSlug: slugRedirects.newSlug }).from(slugRedirects)
      .where(and(eq(slugRedirects.entity, entity), eq(slugRedirects.oldSlug, oldSlug)));
    return row?.newSlug ?? null;
  }

  /** Verified images per product, in order. */
  private async images(db: DbOrTx, ids: readonly string[]): Promise<Map<string, ImageRef[]>> {
    const rows = await db.select({ productId: productImages.productId, key: uploads.key, alt: productImages.alt })
      .from(productImages).innerJoin(uploads, eq(uploads.id, productImages.uploadId))
      .where(and(inArray(productImages.productId, [...ids]), eq(uploads.status, "verified")))
      .orderBy(asc(productImages.productId), asc(productImages.sort), asc(productImages.id));
    return groupBy(rows, (r) => r.productId, (r) => ({ key: r.key, alt: r.alt }));
  }

  private async visibleCategoryIds(db: DbOrTx, ids: readonly string[]): Promise<Map<string, string[]>> {
    const rows = await db.select({ productId: productCategories.productId, categoryId: productCategories.categoryId })
      .from(productCategories).innerJoin(categories, eq(categories.id, productCategories.categoryId))
      .where(and(inArray(productCategories.productId, [...ids]), eq(categories.visible, true)))
      .orderBy(asc(categories.sort));
    return groupBy(rows, (r) => r.productId, (r) => r.categoryId);
  }

  /**
   * The cheapest way to buy each product: over the sizes it can be bought in, the size price plus
   * that size's cheapest frame type (when it offers any). Missing when it can't be bought at all.
   */
  private async fromPrices(db: DbOrTx, ids: readonly string[]): Promise<Map<string, number>> {
    const [rows, linkedTypes] = await Promise.all([
      db.select({ productId: productSizes.productId, sizeId: productSizes.sizeId, priceCents: productSizes.priceCents })
        .from(productSizes).innerJoin(frameSizes, eq(frameSizes.id, productSizes.sizeId))
        .where(and(inArray(productSizes.productId, [...ids]), eq(frameSizes.active, true))),
      this.linkedFrameTypes(db, ids),
    ]);
    const out = new Map<string, number>();
    for (const [productId, sizes] of groupBy(rows, (r) => r.productId, (r) => r)) {
      const offered = offeredFrameTypes(sizes.map((s) => s.sizeId), linkedTypes.get(productId) ?? []);
      const prices = sizes.flatMap((s) => {
        const frame = frameTypeRangeAt(offered, s.sizeId);
        return frame ? [s.priceCents + frame.min] : [];
      });
      if (prices.length > 0) out.set(productId, Math.min(...prices));
    }
    return out;
  }

  /** Each product's active, linked frame types in the shop's order, with every size price they have. */
  private async linkedFrameTypes(db: DbOrTx, ids: readonly string[]): Promise<Map<string, ProductDetailRecord["frameTypes"][number][]>> {
    const rows = await db
      .select({ productId: productFrameTypes.productId, id: frameTypes.id, name: frameTypes.name, description: frameTypes.description, sizeId: frameTypePrices.sizeId, priceCents: frameTypePrices.priceCents })
      .from(productFrameTypes).innerJoin(frameTypes, eq(frameTypes.id, productFrameTypes.frameTypeId))
      .leftJoin(frameTypePrices, eq(frameTypePrices.frameTypeId, frameTypes.id))
      .where(and(inArray(productFrameTypes.productId, [...ids]), eq(frameTypes.active, true)))
      .orderBy(asc(frameTypes.sort), asc(frameTypes.name), asc(frameTypes.id));
    const out = new Map<string, ProductDetailRecord["frameTypes"][number][]>();
    for (const [productId, list] of groupBy(rows, (r) => r.productId, (r) => r)) {
      const types = new Map<string, { id: string; name: string; description: string; prices: { sizeId: string; priceCents: number }[] }>();
      for (const r of list) {
        const type = types.get(r.id) ?? { id: r.id, name: r.name, description: r.description, prices: [] };
        types.set(r.id, type);
        if (r.sizeId !== null && r.priceCents !== null) type.prices.push({ sizeId: r.sizeId, priceCents: r.priceCents });
      }
      out.set(productId, [...types.values()]);
    }
    return out;
  }

  /** Cheapest active frame colour surcharge per product (for "From" prices). */
  private async minSurcharges(db: DbOrTx, ids: readonly string[]): Promise<Map<string, number>> {
    const rows = await db.select({ productId: productColours.productId, surcharge: min(frameColours.surchargeCents) })
      .from(productColours).innerJoin(frameColours, eq(frameColours.id, productColours.colourId))
      .where(and(inArray(productColours.productId, [...ids]), eq(frameColours.active, true)))
      .groupBy(productColours.productId);
    return new Map(rows.flatMap((r) => (r.surcharge === null ? [] : [[r.productId, r.surcharge] as const])));
  }
}
