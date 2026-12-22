import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { CustomerOrderSummary, CustomerOrders } from "@/server/modules/customers";
import type { CustomerOrderRepository, OrderStage } from "./ports";

/** Stages that block account deletion: unpaid, or still in the studio. */
export const OPEN_STAGES: readonly OrderStage[] = ["awaiting_payment", "new", "designing", "proof_sent", "production", "ready_to_ship"];
/**
 * A shipped order also blocks deletion for this long, while it may still be in transit or need a
 * damage remedy. TODO(client): confirm the window (there is no "delivered" stage yet).
 */
export const SHIPPED_GRACE_MS = 14 * 24 * 60 * 60_000;
const BATCH = 100;

/** What the customers module needs from orders for deletion and export (its `CustomerOrders` port). */
export class CustomerOrdersAdapter implements CustomerOrders {
  constructor(private readonly orders: CustomerOrderRepository) {}

  async hasOrdersBlockingDeletion(db: DbOrTx, customerId: CustomerId, now: Date): Promise<boolean> {
    const shippedSince = new Date(now.getTime() - SHIPPED_GRACE_MS);
    return (await this.orders.countOpen(db, customerId, OPEN_STAGES, shippedSince)) > 0;
  }

  anonymiseForCustomer(tx: Tx, customerId: CustomerId, now: Date): Promise<void> {
    return this.orders.anonymiseForCustomer(tx, customerId, now);
  }

  async exportForCustomer(db: DbOrTx, customerId: CustomerId): Promise<readonly Record<string, unknown>[]> {
    const out: Record<string, unknown>[] = [];
    let cursor: { createdAt: Date; id: string } | null = null;
    for (;;) {
      const rows = await this.orders.listForCustomer(db, customerId, cursor, BATCH);
      const page = rows.slice(0, BATCH);
      const items = await this.orders.itemsFor(db, page.map((row) => row.id));
      for (const { id, updatedAt: _u, createdAt, ...order } of page) {
        out.push({ ...order, placedAt: createdAt.toISOString(), items: items.get(id) ?? [] });
      }
      const last = page.at(-1);
      if (rows.length <= BATCH || !last) return out;
      cursor = { createdAt: last.createdAt, id: last.id };
    }
  }

  async summariesForCustomer(db: DbOrTx, customerId: CustomerId, limit: number): Promise<readonly CustomerOrderSummary[]> {
    const rows = await this.orders.listForCustomer(db, customerId, null, limit);
    return rows.slice(0, limit).map((row) => ({
      number: row.number, stage: row.stage, paymentStatus: row.paymentStatus, paymentMethod: row.paymentMethod, totalCents: row.totalCents, placedAt: row.createdAt,
    }));
  }
}
