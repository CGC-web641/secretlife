import "server-only";
import { eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { frameColours, frameSizes, frameTypePrices, frameTypes, productColours, productFrameTypes, products, productSizes } from "@/server/db/schema";
import type { CatalogPriceSource, ProductPriceRecord } from "@/server/modules/pricing";

/** One entry per frame type from its joined price rows (a type with no price rows has an empty list). */
function frameTypesOf(rows: readonly { readonly frameTypeId: string; readonly active: boolean; readonly sizeId: string | null; readonly priceCents: number | null }[]): ProductPriceRecord["frameTypes"][number][] {
  const out = new Map<string, { frameTypeId: string; active: boolean; prices: { sizeId: string; priceCents: number }[] }>();
  for (const r of rows) {
    const type = out.get(r.frameTypeId) ?? { frameTypeId: r.frameTypeId, active: r.active, prices: [] };
    out.set(r.frameTypeId, type);
    if (r.sizeId !== null && r.priceCents !== null) type.prices.push({ sizeId: r.sizeId, priceCents: r.priceCents });
  }
  return [...out.values()];
}

/** Current prices for the pricing module's quotes. Joins the option tables read-only (ADR 0009). */
export class DrizzleProductPriceSource implements CatalogPriceSource {
  async priceData(db: DbOrTx, productIds: readonly string[]): Promise<ProductPriceRecord[]> {
    if (productIds.length === 0) return [];
    const ids = [...productIds];
    const [rows, sizes, colours, types] = await Promise.all([
      db.select({ id: products.id, kind: products.kind, status: products.status, discountPct: products.discountPct, discountEndsAt: products.discountEndsAt })
        .from(products).where(inArray(products.id, ids)),
      db.select({ productId: productSizes.productId, sizeId: productSizes.sizeId, priceCents: productSizes.priceCents, active: frameSizes.active })
        .from(productSizes).innerJoin(frameSizes, eq(frameSizes.id, productSizes.sizeId)).where(inArray(productSizes.productId, ids)),
      db.select({ productId: productColours.productId, colourId: productColours.colourId, surchargeCents: frameColours.surchargeCents, active: frameColours.active })
        .from(productColours).innerJoin(frameColours, eq(frameColours.id, productColours.colourId)).where(inArray(productColours.productId, ids)),
      db.select({ productId: productFrameTypes.productId, frameTypeId: frameTypes.id, active: frameTypes.active, sizeId: frameTypePrices.sizeId, priceCents: frameTypePrices.priceCents })
        .from(productFrameTypes).innerJoin(frameTypes, eq(frameTypes.id, productFrameTypes.frameTypeId))
        .leftJoin(frameTypePrices, eq(frameTypePrices.frameTypeId, frameTypes.id)).where(inArray(productFrameTypes.productId, ids)),
    ]);
    return rows.map((row) => ({
      ...row,
      sizes: sizes.filter((s) => s.productId === row.id).map(({ productId: _p, ...size }) => size),
      colours: colours.filter((c) => c.productId === row.id).map(({ productId: _p, ...colour }) => colour),
      frameTypes: frameTypesOf(types.filter((t) => t.productId === row.id)),
    }));
  }
}
