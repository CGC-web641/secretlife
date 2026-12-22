import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, lte } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { orderItemPhotos, orderItems, orders, shipments } from "@/server/db/schema";
import type { OrderStage } from "@/shared/schemas/orders";
import type { InstantRange } from "../domain/period";
import type { DeadlineRow, UploadRow } from "../ports";

// Studio figures for the dashboard (prompt 13): what designers and the owner both see.

/** Paid orders the studio still has to send. */
export const STUDIO_STAGES: readonly OrderStage[] = ["new", "designing", "proof_sent", "production", "ready_to_ship"];
/** Orders whose photos are waiting for a designer. */
const DESIGN_STAGES: readonly OrderStage[] = ["new", "designing"];

export async function stageCounts(db: DbOrTx): Promise<Partial<Record<OrderStage, number>>> {
  const rows = await db.select({ stage: orders.stage, n: count() }).from(orders).groupBy(orders.stage);
  return Object.fromEntries(rows.map((r) => [r.stage, Number(r.n)]));
}

export async function shippedCount(db: DbOrTx, range: InstantRange): Promise<number> {
  const [row] = await db.select({ n: count() }).from(shipments).where(and(gte(shipments.shippedAt, range.from), lt(shipments.shippedAt, range.to)));
  return Number(row?.n ?? 0);
}

export async function deadlines(db: DbOrTx, until: string, limit: number): Promise<DeadlineRow[]> {
  const rows = await db
    .select({
      orderId: orders.id, number: orders.number, customerName: orders.contactName, occasion: orders.occasion, stage: orders.stage, neededBy: orders.neededBy,
    })
    .from(orders)
    .where(and(inArray(orders.stage, [...STUDIO_STAGES]), isNotNull(orders.neededBy), lte(orders.neededBy, until)))
    .orderBy(asc(orders.neededBy), asc(orders.number))
    .limit(limit);
  return rows.flatMap((r) => (r.neededBy ? [{ ...r, neededBy: r.neededBy }] : []));
}

export function latestUploads(db: DbOrTx, limit: number): Promise<UploadRow[]> {
  return db
    .select({ orderId: orders.id, number: orders.number, stage: orders.stage, slot: orderItemPhotos.slot, uploadId: orderItemPhotos.uploadId })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .innerJoin(orderItemPhotos, eq(orderItemPhotos.orderItemId, orderItems.id))
    .where(inArray(orders.stage, [...DESIGN_STAGES]))
    .orderBy(desc(orders.createdAt), asc(orderItems.createdAt), asc(orderItemPhotos.slot))
    .limit(limit);
}
