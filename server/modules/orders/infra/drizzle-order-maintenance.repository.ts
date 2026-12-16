import "server-only";
import { and, asc, eq, gte, inArray, lt, lte, ne, notExists, notLike, sql } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { orderEvents, orders, shipments } from "@/server/db/schema";
import { ADDRESS_REMOVED, type DeadlineOrder, type OrderMaintenanceRepository, type OrderRef } from "../maintenance-ports";
import type { OrderStage } from "../ports";

export const REVIEW_REQUESTED_EVENT = "order.review_requested";
/** Account deletion rewrites the order's email to this domain (customers module). */
const DELETED_EMAIL = "%@deleted.invalid";

/** Scheduled reads and writes on orders (prompt 12). */
export class DrizzleOrderMaintenanceRepository implements OrderMaintenanceRepository {
  async shippedWithAddressBefore(db: DbOrTx, cutoff: Date, limit: number): Promise<OrderRef[]> {
    return db
      .select({ id: orders.id, number: orders.number })
      .from(orders)
      .innerJoin(shipments, eq(shipments.orderId, orders.id))
      .where(and(eq(orders.stage, "shipped"), lt(shipments.shippedAt, cutoff), ne(orders.address, ADDRESS_REMOVED)))
      .orderBy(asc(shipments.shippedAt), asc(orders.id))
      .limit(limit);
  }

  async anonymiseAddress(tx: Tx, orderId: string, now: Date): Promise<boolean> {
    const rows = await tx
      .update(orders)
      .set({ address: ADDRESS_REMOVED, apartment: null, postalCode: null, updatedAt: now })
      .where(and(eq(orders.id, orderId), ne(orders.address, ADDRESS_REMOVED)))
      .returning({ id: orders.id });
    return rows.length > 0;
  }

  async dueForReviewRequest(db: DbOrTx, w: { readonly from: Date; readonly to: Date; readonly limit: number }): Promise<OrderRef[]> {
    const asked = db
      .select({ one: sql`1` })
      .from(orderEvents)
      .where(and(eq(orderEvents.orderId, orders.id), eq(orderEvents.type, REVIEW_REQUESTED_EVENT)));
    return db
      .select({ id: orders.id, number: orders.number })
      .from(orders)
      .innerJoin(shipments, eq(shipments.orderId, orders.id))
      .where(and(
        eq(orders.stage, "shipped"), gte(shipments.shippedAt, w.from), lt(shipments.shippedAt, w.to),
        notLike(orders.contactEmail, DELETED_EMAIL), notExists(asked),
      ))
      .orderBy(asc(shipments.shippedAt), asc(orders.id))
      .limit(w.limit);
  }

  async upcomingDeadlines(db: DbOrTx, o: { readonly until: string; readonly stages: readonly OrderStage[]; readonly limit: number }): Promise<DeadlineOrder[]> {
    const rows = await db
      .select({ id: orders.id, number: orders.number, neededBy: orders.neededBy, stage: orders.stage })
      .from(orders)
      .where(and(inArray(orders.stage, [...o.stages]), lte(orders.neededBy, o.until)))
      .orderBy(asc(orders.neededBy), asc(orders.number))
      .limit(o.limit);
    return rows.flatMap((row) => (row.neededBy === null ? [] : [{ ...row, neededBy: row.neededBy }]));
  }
}
