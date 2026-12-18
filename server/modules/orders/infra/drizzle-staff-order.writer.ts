import "server-only";
import { and, eq } from "drizzle-orm";
import type { Tx } from "@/server/db/client";
import { orderEvents, orders, productionChecks, shipments } from "@/server/db/schema";
import { actorRef } from "@/server/domain/request-context";
import type { NewOrderEvent, StaffOrderWriter } from "../staff-ports";

/** Staff writes (the `StaffOrderWriter` port). Stage changes are `UPDATE … WHERE stage = :from RETURNING`. */
export class DrizzleStaffOrderWriter implements StaffOrderWriter {
  async changeStage(tx: Tx, change: Parameters<StaffOrderWriter["changeStage"]>[1]): Promise<boolean> {
    const set = { stage: change.to, updatedAt: change.now, ...(change.cancelledReason ? { cancelledReason: change.cancelledReason } : {}) };
    const rows = await tx.update(orders).set(set).where(and(eq(orders.id, change.orderId), eq(orders.stage, change.from))).returning({ id: orders.id });
    return rows.length > 0;
  }

  async addEvent(tx: Tx, event: NewOrderEvent): Promise<void> {
    const actor = actorRef(event.rc.actor);
    await tx.insert(orderEvents).values({
      id: event.id, orderId: event.orderId, type: event.type, actorType: actor.type, actorId: actor.id, data: { ...event.data }, createdAt: event.now,
    });
  }

  async setProductionCheck(tx: Tx, check: Parameters<StaffOrderWriter["setProductionCheck"]>[1]): Promise<boolean> {
    if (!check.done) {
      const removed = await tx
        .delete(productionChecks)
        .where(and(eq(productionChecks.orderId, check.orderId), eq(productionChecks.step, check.step)))
        .returning({ id: productionChecks.id });
      return removed.length > 0;
    }
    const added = await tx
      .insert(productionChecks)
      .values({ id: check.id, orderId: check.orderId, step: check.step, doneBy: check.adminId, doneAt: check.now })
      .onConflictDoNothing({ target: [productionChecks.orderId, productionChecks.step] })
      .returning({ id: productionChecks.id });
    return added.length > 0;
  }

  async insertShipment(tx: Tx, shipment: Parameters<StaffOrderWriter["insertShipment"]>[1]): Promise<boolean> {
    const rows = await tx.insert(shipments).values(shipment).onConflictDoNothing({ target: shipments.orderId }).returning({ id: shipments.id });
    return rows.length > 0;
  }
}
