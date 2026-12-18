import "server-only";
import { and, asc, desc, eq, inArray, lte, ne, notExists, or, sql, type SQL } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { orderEvents, orders } from "@/server/db/schema";
import { actorRef } from "@/server/domain/request-context";
import type { Change, OrderEventInput, OrderStage, PaymentMethod, PaymentOrder, PaymentOrderStore, PaymentStatus } from "@/server/modules/payments";

const columns = {
  id: orders.id, number: orders.number, customerId: orders.customerId, paymentMethod: orders.paymentMethod,
  paymentStatus: orders.paymentStatus, stage: orders.stage, totalCents: orders.totalCents, expiresAt: orders.expiresAt,
  contactName: orders.contactName, contactEmail: orders.contactEmail, phone: orders.phone, address: orders.address, city: orders.city,
};

/**
 * Orders as the payments module reads and changes them (its `PaymentOrderStore` port). Every
 * write is `UPDATE … WHERE <expected state> RETURNING`, so a repeat or a race changes nothing.
 */
export class DrizzlePaymentOrderStore implements PaymentOrderStore {
  async findById(db: DbOrTx, orderId: string): Promise<PaymentOrder | null> {
    const [row] = await db.select(columns).from(orders).where(eq(orders.id, orderId));
    return row ?? null;
  }

  async findByNumber(db: DbOrTx, number: string): Promise<PaymentOrder | null> {
    const [row] = await db.select(columns).from(orders).where(eq(orders.number, number));
    return row ?? null;
  }

  async findByNumberForCustomer(db: DbOrTx, customerId: string, number: string): Promise<PaymentOrder | null> {
    const [row] = await db.select(columns).from(orders).where(and(eq(orders.number, number), eq(orders.customerId, customerId)));
    return row ?? null;
  }

  async changePaymentStatus(
    tx: Tx,
    orderId: string,
    change: Change<PaymentStatus>,
    options: { readonly now: Date; readonly method?: PaymentMethod; readonly stages?: readonly OrderStage[] },
  ): Promise<boolean> {
    const where: SQL[] = [eq(orders.id, orderId), inArray(orders.paymentStatus, [...change.from])];
    if (options.method) where.push(eq(orders.paymentMethod, options.method));
    if (options.stages) where.push(inArray(orders.stage, [...options.stages]));
    return this.update(tx, { paymentStatus: change.to, updatedAt: options.now }, where);
  }

  async changeStage(tx: Tx, orderId: string, change: Change<OrderStage>, options: { readonly now: Date; readonly cancelledReason?: string }): Promise<boolean> {
    const set = { stage: change.to, updatedAt: options.now, ...(options.cancelledReason ? { cancelledReason: options.cancelledReason } : {}) };
    return this.update(tx, set, [eq(orders.id, orderId), inArray(orders.stage, [...change.from])]);
  }

  async markNeedsReview(tx: Tx, orderId: string, now: Date): Promise<void> {
    await tx.update(orders).set({ needsReview: true, updatedAt: now }).where(eq(orders.id, orderId));
  }

  async setExpiry(tx: Tx, orderId: string, expiresAt: Date, now: Date): Promise<void> {
    await tx.update(orders).set({ expiresAt, updatedAt: now }).where(eq(orders.id, orderId));
  }

  async addEvent(tx: Tx, event: OrderEventInput): Promise<void> {
    const actor = actorRef(event.rc.actor);
    await tx.insert(orderEvents).values({ id: event.id, orderId: event.orderId, type: event.type, actorType: actor.type, actorId: actor.id, data: { ...event.data }, createdAt: event.now });
  }

  async latestEventData(db: DbOrTx, orderId: string, type: string): Promise<Readonly<Record<string, unknown>> | null> {
    const [row] = await db
      .select({ data: orderEvents.data })
      .from(orderEvents)
      .where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, type)))
      .orderBy(desc(orderEvents.createdAt), desc(orderEvents.id))
      .limit(1);
    return row?.data ?? null;
  }

  async listExpired(db: DbOrTx, now: Date, limit: number): Promise<PaymentOrder[]> {
    // A bank order whose customer sent a slip stays open until staff check it.
    const slipSent = db
      .select({ one: sql`1` })
      .from(orderEvents)
      .where(and(eq(orderEvents.orderId, orders.id), eq(orderEvents.type, "payment.slip_submitted")));
    return db
      .select(columns)
      .from(orders)
      .where(and(
        eq(orders.paymentStatus, "pending"), lte(orders.expiresAt, now), eq(orders.stage, "awaiting_payment"),
        or(ne(orders.paymentMethod, "bank"), notExists(slipSent)),
      ))
      .orderBy(asc(orders.expiresAt), asc(orders.id))
      .limit(limit);
  }

  private async update(tx: Tx, set: Partial<typeof orders.$inferInsert>, where: readonly SQL[]): Promise<boolean> {
    const rows = await tx.update(orders).set(set).where(and(...where)).returning({ id: orders.id });
    return rows.length > 0;
  }
}
