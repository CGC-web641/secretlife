import "server-only";
import { eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { frameColours, frameSizes, productColours, products, productSizes } from "@/server/db/schema";
import type { CatalogPriceSource, ProductPriceRecord } from "@/server/modules/pricing";

/** Current prices for the pricing module's quotes. Joins the option tables read-only (ADR 0009). */
export class DrizzleProductPriceSource implements CatalogPriceSource {
  async priceData(db: DbOrTx, productIds: readonly string[]): Promise<ProductPriceRecord[]> {
    if (productIds.length === 0) return [];
    const ids = [...productIds];
    const [rows, sizes, colours] = await Promise.all([
      db.select({ id: products.id, kind: products.kind, status: products.status, discountPct: products.discountPct, discountEndsAt: products.discountEndsAt })
        .from(products).where(inArray(products.id, ids)),
      db.select({ productId: productSizes.productId, sizeId: productSizes.sizeId, priceCents: productSizes.priceCents, active: frameSizes.active })
        .from(productSizes).innerJoin(frameSizes, eq(frameSizes.id, productSizes.sizeId)).where(inArray(productSizes.productId, ids)),
      db.select({ productId: productColours.productId, colourId: productColours.colourId, surchargeCents: frameColours.surchargeCents, active: frameColours.active })
        .from(productColours).innerJoin(frameColours, eq(frameColours.id, productColours.colourId)).where(inArray(productColours.productId, ids)),
    ]);
    return rows.map((row) => ({
      ...row,
      sizes: sizes.filter((s) => s.productId === row.id).map(({ productId: _p, ...size }) => size),
      colours: colours.filter((c) => c.productId === row.id).map(({ productId: _p, ...colour }) => colour),
    }));
  }
}
