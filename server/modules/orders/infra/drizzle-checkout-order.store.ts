import "server-only";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { orderAddOns, orderEvents, orderItemPhotos, orderItems, orders } from "@/server/db/schema";
import { actorRef } from "@/server/domain/request-context";
import type { CheckoutOrderStore, NewOrderItemRecord, NewOrderRecord, StoredOrder } from "@/server/modules/checkout";

const columns = {
  id: orders.id, number: orders.number, customerId: orders.customerId, paymentMethod: orders.paymentMethod,
  paymentStatus: orders.paymentStatus, stage: orders.stage, subtotalCents: orders.subtotalCents, addonsCents: orders.addonsCents,
  shippingCents: orders.shippingCents, discountCents: orders.discountCents, totalCents: orders.totalCents,
  contactName: orders.contactName, contactEmail: orders.contactEmail, phone: orders.phone, address: orders.address,
  city: orders.city, neededBy: orders.neededBy,
};

/** Stages in which a COD order still counts as open for the per-phone limit. */
const OPEN_COD_STAGES = ["awaiting_payment", "new", "designing", "proof_sent", "production"] as const;

/** Orders as the checkout module writes and reads them (its `CheckoutOrderStore` port). */
export class DrizzleCheckoutOrderStore implements CheckoutOrderStore {
  async findByIdempotencyKey(db: DbOrTx, key: string): Promise<StoredOrder | null> {
    const [row] = await db.select(columns).from(orders).where(eq(orders.idempotencyKey, key));
    return row ?? null;
  }

  async findByNumberForCustomer(db: DbOrTx, customerId: string, number: string): Promise<StoredOrder | null> {
    const [row] = await db.select(columns).from(orders).where(and(eq(orders.number, number), eq(orders.customerId, customerId)));
    return row ?? null;
  }

  async countOpenCodForPhone(db: DbOrTx, phone: string): Promise<number> {
    const [row] = await db
      .select({ n: count() })
      .from(orders)
      .where(and(eq(orders.phone, phone), eq(orders.paymentMethod, "cod"), eq(orders.paymentStatus, "pending"), inArray(orders.stage, [...OPEN_COD_STAGES])));
    return row?.n ?? 0;
  }

  async lastPhoneForCustomer(db: DbOrTx, customerId: string): Promise<string | null> {
    const [row] = await db.select({ phone: orders.phone }).from(orders).where(eq(orders.customerId, customerId)).orderBy(desc(orders.createdAt), desc(orders.id)).limit(1);
    return row?.phone ?? null;
  }

  async insertOrder(tx: Tx, order: NewOrderRecord): Promise<{ readonly number: string }> {
    const { now, ...fields } = order;
    const [row] = await tx
      .insert(orders)
      .values({ ...fields, termsAcceptedAt: now, createdAt: now, updatedAt: now })
      .returning({ number: orders.number });
    if (!row) throw new Error("order insert returned no row");
    return row;
  }

  async insertItems(tx: Tx, orderId: string, items: readonly NewOrderItemRecord[], now: Date): Promise<void> {
    if (items.length === 0) return;
    // Readers sort items by (created_at, id); a millisecond apart keeps them in cart order.
    await tx.insert(orderItems).values(items.map(({ photos: _p, ...item }, i) => ({ ...item, orderId, createdAt: new Date(now.getTime() + i) })));
    const photos = items.flatMap((item) => item.photos.map((photo, slot) => ({ id: photo.id, orderItemId: item.id, uploadId: photo.uploadId, slot: slot + 1 })));
    if (photos.length > 0) await tx.insert(orderItemPhotos).values(photos);
  }

  async insertAddOns(tx: Tx, orderId: string, addOns: readonly { readonly id: string; readonly addOnId: string; readonly name: string; readonly priceCents: number }[]): Promise<void> {
    if (addOns.length === 0) return;
    await tx.insert(orderAddOns).values(addOns.map((a) => ({ id: a.id, orderId, addOnId: a.addOnId, nameSnapshot: a.name, priceCents: a.priceCents })));
  }

  async addEvent(tx: Tx, event: Parameters<CheckoutOrderStore["addEvent"]>[1]): Promise<void> {
    const actor = actorRef(event.rc.actor);
    await tx.insert(orderEvents).values({ id: event.id, orderId: event.orderId, type: event.type, actorType: actor.type, actorId: actor.id, data: { ...event.data }, createdAt: event.now });
  }

  async itemsFor(db: DbOrTx, orderId: string): Promise<{ productName: string; sizeLabel: string; colourName: string | null; qty: number }[]> {
    return db
      .select({ productName: orderItems.productName, sizeLabel: orderItems.sizeLabel, colourName: orderItems.colourName, qty: orderItems.qty })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.createdAt), asc(orderItems.id));
  }
}
