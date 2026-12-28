import "server-only";
import { inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { products } from "@/server/db/schema";
import type { ReviewProduct, ReviewProducts } from "@/server/modules/reviews";

/** Product names and slugs for the reviews module (its `ReviewProducts` port). */
export class DrizzleReviewProductSource implements ReviewProducts {
  async findForReviews(db: DbOrTx, productIds: readonly string[]): Promise<readonly ReviewProduct[]> {
    if (productIds.length === 0) return [];
    const rows = await db.select({ id: products.id, name: products.name, slug: products.slug, status: products.status })
      .from(products).where(inArray(products.id, [...new Set(productIds)]));
    return rows.map(({ status, ...p }) => ({ ...p, active: status === "active" }));
  }
}
