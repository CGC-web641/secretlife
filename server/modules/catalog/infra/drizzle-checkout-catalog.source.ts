import "server-only";
import { inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { frameColours, frameSizes, frameTypes, products } from "@/server/db/schema";
import type { CheckoutCatalog } from "@/server/modules/checkout";
import { isSoldOut } from "../domain/stock";

const unique = (ids: readonly string[]): string[] => [...new Set(ids)];

/** Product, size, colour and frame type snapshots for the checkout module (its `CheckoutCatalog` port). Read-only. */
export class DrizzleCheckoutCatalogSource implements CheckoutCatalog {
  async snapshot(db: DbOrTx, ids: Parameters<CheckoutCatalog["snapshot"]>[1]): ReturnType<CheckoutCatalog["snapshot"]> {
    const [productRows, sizes, colours, types] = await Promise.all([
      ids.productIds.length === 0 ? [] : db
        .select({ id: products.id, name: products.name, slug: products.slug, kind: products.kind, photoSlots: products.photoSlots, textFields: products.textFields, soldOut: products.soldOut, stockQuantity: products.stockQuantity })
        .from(products).where(inArray(products.id, unique(ids.productIds))),
      ids.sizeIds.length === 0 ? [] : db
        .select({ id: frameSizes.id, label: frameSizes.label, widthIn: frameSizes.widthIn, heightIn: frameSizes.heightIn })
        .from(frameSizes).where(inArray(frameSizes.id, unique(ids.sizeIds))),
      ids.colourIds.length === 0 ? [] : db
        .select({ id: frameColours.id, name: frameColours.name, hex: frameColours.hex })
        .from(frameColours).where(inArray(frameColours.id, unique(ids.colourIds))),
      ids.frameTypeIds.length === 0 ? [] : db
        .select({ id: frameTypes.id, name: frameTypes.name })
        .from(frameTypes).where(inArray(frameTypes.id, unique(ids.frameTypeIds))),
    ]);
    return { products: productRows.map((p) => ({ ...p, soldOut: isSoldOut(p) })), sizes, colours, frameTypes: types };
  }
}
