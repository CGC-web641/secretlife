import "server-only";
import { and, asc, eq, type SQL } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { productColours, productFrameTypes, products, productSizes } from "@/server/db/schema";
import type { AffectedProductDto } from "@/shared/catalog";

/**
 * Products linked to a size, colour or frame type: the settings module's `OptionUsage` port, implemented here
 * because the catalog owns the product tables. `activeOnly` lists live products (deactivation
 * warnings); otherwise every linked product counts (a hard delete would break their links).
 */
export class DrizzleOptionUsage {
  async productsUsingOption(db: DbOrTx, kind: "size" | "colour" | "frame_type", id: string, options: { readonly activeOnly: boolean }): Promise<AffectedProductDto[]> {
    const live = (where: SQL): SQL | undefined => (options.activeOnly ? and(where, eq(products.status, "active")) : where);
    const columns = { id: products.id, slug: products.slug, name: products.name };
    if (kind === "size") {
      return db.select(columns).from(productSizes).innerJoin(products, eq(products.id, productSizes.productId))
        .where(live(eq(productSizes.sizeId, id))).orderBy(asc(products.name));
    }
    if (kind === "frame_type") {
      return db.select(columns).from(productFrameTypes).innerJoin(products, eq(products.id, productFrameTypes.productId))
        .where(live(eq(productFrameTypes.frameTypeId, id))).orderBy(asc(products.name));
    }
    return db.select(columns).from(productColours).innerJoin(products, eq(products.id, productColours.productId))
      .where(live(eq(productColours.colourId, id))).orderBy(asc(products.name));
  }
}
