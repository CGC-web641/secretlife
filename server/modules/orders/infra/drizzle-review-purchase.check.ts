import "server-only";
import { and, eq, inArray, ne } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { orderItems, orders } from "@/server/db/schema";
import type { ReviewPurchases } from "@/server/modules/reviews";

/** "Verified buyer" for the reviews module (its `ReviewPurchases` port). */
export class DrizzleReviewPurchaseCheck implements ReviewPurchases {
  async hasPaidOrderWith(db: DbOrTx, customerId: string, productId: string): Promise<boolean> {
    const rows = await db.select({ id: orders.id }).from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(and(
        eq(orders.customerId, customerId), eq(orderItems.productId, productId),
        inArray(orders.paymentStatus, ["paid", "partially_refunded"]), ne(orders.stage, "cancelled"),
      ))
      .limit(1);
    return rows.length > 0;
  }
}
