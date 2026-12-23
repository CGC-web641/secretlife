import "server-only";
import { and, asc, count, desc, eq, gte, inArray, lt, or } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { orderEvents, orderItems, orders } from "@/server/db/schema";
import type { CustomerId } from "@/server/domain/ids";
import type { Cursor } from "@/server/lib/pagination";
import type { CustomerOrderRepository, CustomerOrderRow, OrderEventRow, OrderItemRow, OrderStage } from "../ports";

const columns = {
  id: orders.id, number: orders.number, stage: orders.stage, paymentMethod: orders.paymentMethod,
  paymentStatus: orders.paymentStatus, subtotalCents: orders.subtotalCents, addonsCents: orders.addonsCents,
  shippingCents: orders.shippingCents, discountCents: orders.discountCents, totalCents: orders.totalCents,
  contactName: orders.contactName, phone: orders.phone, address: orders.address, apartment: orders.apartment,
  city: orders.city, district: orders.district, postalCode: orders.postalCode, createdAt: orders.createdAt, updatedAt: orders.updatedAt,
};

/** Placeholders after account deletion. The phone keeps the E.164 shape the table requires. */
const ANONYMISED = { contactName: "Deleted customer", phone: "+94700000000", address: "Removed", city: "Removed" } as const;

export class DrizzleCustomerOrderRepository implements CustomerOrderRepository {
  async listForCustomer(db: DbOrTx, customerId: CustomerId, cursor: Cursor | null, limit: number): Promise<CustomerOrderRow[]> {
    const after = cursor
      ? or(lt(orders.createdAt, cursor.createdAt), and(eq(orders.createdAt, cursor.createdAt), lt(orders.id, cursor.id)))
      : undefined;
    return db
      .select(columns)
      .from(orders)
      .where(and(eq(orders.customerId, customerId), after))
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(limit + 1);
  }

  async findByNumberForCustomer(db: DbOrTx, customerId: CustomerId, number: string): Promise<CustomerOrderRow | null> {
    const [row] = await db.select(columns).from(orders).where(and(eq(orders.number, number), eq(orders.customerId, customerId)));
    return row ?? null;
  }

  async itemsFor(db: DbOrTx, orderIds: readonly string[]): Promise<Map<string, OrderItemRow[]>> {
    const byOrder = new Map<string, OrderItemRow[]>();
    if (orderIds.length === 0) return byOrder;
    const rows = await db
      .select({
        orderId: orderItems.orderId, productName: orderItems.productName, sizeLabel: orderItems.sizeLabel,
        colourName: orderItems.colourName, frameTypeName: orderItems.frameTypeName, qty: orderItems.qty, unitPriceCents: orderItems.unitPriceCents,
        personalisation: orderItems.personalisation,
      })
      .from(orderItems)
      .where(inArray(orderItems.orderId, [...orderIds]))
      .orderBy(asc(orderItems.createdAt), asc(orderItems.id));
    for (const { orderId, ...item } of rows) {
      const list = byOrder.get(orderId) ?? [];
      list.push(item);
      byOrder.set(orderId, list);
    }
    return byOrder;
  }

  async eventsFor(db: DbOrTx, orderId: string): Promise<OrderEventRow[]> {
    return db
      .select({ type: orderEvents.type, createdAt: orderEvents.createdAt })
      .from(orderEvents)
      .where(eq(orderEvents.orderId, orderId))
      .orderBy(asc(orderEvents.createdAt), asc(orderEvents.id));
  }

  async countOpen(db: DbOrTx, customerId: CustomerId, stages: readonly OrderStage[], shippedSince: Date): Promise<number> {
    const [row] = await db
      .select({ n: count() })
      .from(orders)
      .where(
        and(
          eq(orders.customerId, customerId),
          or(inArray(orders.stage, [...stages]), and(eq(orders.stage, "shipped"), gte(orders.updatedAt, shippedSince))),
        ),
      );
    return row?.n ?? 0;
  }

  async anonymiseForCustomer(tx: Tx, customerId: CustomerId, now: Date): Promise<void> {
    await tx
      .update(orders)
      .set({
        ...ANONYMISED, contactEmail: `deleted-${customerId}@deleted.invalid`, apartment: null, postalCode: null,
        occasion: null, giftMessage: null, updatedAt: now,
      })
      .where(eq(orders.customerId, customerId));
    const ids = tx.select({ id: orders.id }).from(orders).where(eq(orders.customerId, customerId));
    await tx.update(orderItems).set({ personalisation: {}, instructions: null }).where(inArray(orderItems.orderId, ids));
  }
}
