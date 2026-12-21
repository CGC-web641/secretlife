import "server-only";
import { and, asc, eq, exists, gt, inArray, lte, sql, type SQL } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { orderItems, orders } from "@/server/db/schema";
import type { OrderStockRepository, StockLine } from "../order-stock";

const lapsedAt = (now: Date): SQL | undefined =>
  and(eq(orders.stage, "awaiting_payment"), inArray(orders.paymentStatus, ["failed", "cancelled", "expired"]), lte(orders.expiresAt, now));

/** `order_items.stock_taken` (the `OrderStockRepository` port). */
export class DrizzleOrderStockRepository implements OrderStockRepository {
  async lines(tx: Tx, orderId: string, state: "held" | "returned"): Promise<StockLine[]> {
    const rows = await tx
      .select({ itemId: orderItems.id, productId: orderItems.productId, qty: orderItems.qty, stockTaken: orderItems.stockTaken })
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orderId), state === "held" ? gt(orderItems.stockTaken, 0) : eq(orderItems.stockTaken, 0)))
      .orderBy(asc(orderItems.id))
      .for("update");
    return rows.map((row) => ({ ...row, stockTaken: row.stockTaken ?? 0 }));
  }

  async setTaken(tx: Tx, itemId: string, pieces: number | null): Promise<void> {
    await tx.update(orderItems).set({ stockTaken: pieces }).where(eq(orderItems.id, itemId));
  }

  async lapsed(db: DbOrTx, now: Date, limit: number): Promise<{ id: string; number: string }[]> {
    const holding = db.select({ one: sql`1` }).from(orderItems).where(and(eq(orderItems.orderId, orders.id), gt(orderItems.stockTaken, 0)));
    return db.select({ id: orders.id, number: orders.number }).from(orders).where(and(lapsedAt(now), exists(holding))).orderBy(asc(orders.expiresAt), asc(orders.id)).limit(limit);
  }

  async lockLapsed(tx: Tx, orderId: string, now: Date): Promise<boolean> {
    const rows = await tx.select({ id: orders.id }).from(orders).where(and(eq(orders.id, orderId), lapsedAt(now))).for("update");
    return rows.length > 0;
  }
}
