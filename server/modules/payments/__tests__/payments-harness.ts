import { createHash } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { auditLog, bankVerifications, orderEvents, orders, outbox, paymentAttempts, paymentEvents, refunds } from "@/server/db/schema";
import type { AdminUserId, CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, TEST_PAYHERE_CONFIG, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

type OrderRow = typeof orders.$inferSelect;
type AttemptRow = typeof paymentAttempts.$inferSelect;

/** Upper-case MD5 with node:crypto: a second, independent implementation for known-answer checks. */
export const nodeMd5 = (text: string): string => createHash("md5").update(text, "utf8").digest("hex").toUpperCase();

export interface NotifyParams {
  readonly orderId: string;
  readonly amount: string;
  readonly statusCode: string;
  readonly paymentId?: string;
  readonly currency?: string;
  readonly merchantId?: string;
  /** Extra form fields (card details, method…). */
  readonly extra?: Readonly<Record<string, string>>;
  /** Replaces the computed signature. */
  readonly md5sig?: string;
}

/** A notify body as PayHere sends it, signed with the test merchant secret. */
export function signedNotify(p: NotifyParams): URLSearchParams {
  const merchantId = p.merchantId ?? TEST_PAYHERE_CONFIG.merchantId;
  const currency = p.currency ?? "LKR";
  const sig = nodeMd5(`${merchantId}${p.orderId}${p.amount}${currency}${p.statusCode}${nodeMd5(TEST_PAYHERE_CONFIG.merchantSecret)}`);
  return new URLSearchParams({
    merchant_id: merchantId, order_id: p.orderId, payment_id: p.paymentId ?? "320025071278", payhere_amount: p.amount,
    payhere_currency: currency, status_code: p.statusCode, md5sig: p.md5sig ?? sig, method: "VISA", status_message: "Successfully completed",
    ...p.extra,
  });
}

export interface PaymentsHarness {
  readonly c: TestContainer;
  readonly f: Factories;
  readonly db: Db;
  /** The customer who owns the orders made by `cardOrder`/`order`. */
  readonly customer: RequestContext;
  readonly owner: RequestContext;
  readonly designer: RequestContext;
  /** PayHere's notify actor. */
  readonly payhere: RequestContext;
  readonly anonymous: RequestContext;
  /** An order of the harness customer (factory row; card, awaiting payment, unpaid by default). */
  order(overrides?: Parameters<Factories["makeOrder"]>[0]): Promise<OrderRow>;
  /** A card order with its first attempt (`<number>-1`, pending). */
  cardOrder(overrides?: Parameters<Factories["makeOrder"]>[0]): Promise<{ readonly order: OrderRow; readonly attempt: AttemptRow }>;
  /** A card order PayHere has paid (notify 2 applied). */
  paidCardOrder(): Promise<{ readonly order: OrderRow; readonly attempt: AttemptRow }>;
  notify(form: URLSearchParams): ReturnType<TestContainer["payments"]["notify"]["handle"]>;
  orderRow(id: string): Promise<OrderRow>;
  attempts(orderId: string): Promise<AttemptRow[]>;
  events(): Promise<(typeof paymentEvents.$inferSelect)[]>;
  orderEvents(orderId: string): Promise<(typeof orderEvents.$inferSelect)[]>;
  refunds(orderId: string): Promise<(typeof refunds.$inferSelect)[]>;
  bankVerifications(orderId: string): Promise<(typeof bankVerifications.$inferSelect)[]>;
  audit(action: string): Promise<(typeof auditLog.$inferSelect)[]>;
  outbox(type: string): Promise<(typeof outbox.$inferSelect)[]>;
}

export async function createPaymentsHarness(db: Db, options: { readonly seed?: number } = {}): Promise<PaymentsHarness> {
  const c = createTestContainer(db, options.seed ? { seed: options.seed } : {});
  const f = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const customerRow = await f.makeCustomer();
  const ownerRow = await f.makeAdmin({ role: "owner" });
  const designerRow = await f.makeAdmin({ role: "designer" });

  const order: PaymentsHarness["order"] = (overrides = {}) =>
    f.makeOrder({ customer: customerRow, stage: "awaiting_payment", paymentStatus: "pending", method: "card", ...overrides });
  const cardOrder: PaymentsHarness["cardOrder"] = async (overrides = {}) => {
    const row = await order(overrides);
    return { order: row, attempt: await f.makePaymentAttempt({ order: row }) };
  };
  const notify: PaymentsHarness["notify"] = (form) => c.payments.notify.handle(testRequestContext({ type: "payhere" }), form);

  return {
    c, f, db, order, cardOrder, notify,
    customer: testRequestContext({ type: "customer", id: customerRow.id as CustomerId, verified: true }),
    owner: testRequestContext({ type: "admin", id: ownerRow.id as AdminUserId, role: "owner" }),
    designer: testRequestContext({ type: "admin", id: designerRow.id as AdminUserId, role: "designer" }),
    payhere: testRequestContext({ type: "payhere" }),
    anonymous: testRequestContext(),
    async paidCardOrder() {
      const made = await cardOrder();
      await notify(signedNotify({ orderId: made.attempt.payhereOrderId, amount: made.attempt.amountStr, statusCode: "2" }));
      return made;
    },
    orderRow: async (id) => {
      const [row] = await db.select().from(orders).where(eq(orders.id, id));
      if (!row) throw new Error(`no order ${id}`);
      return row;
    },
    attempts: (orderId) => db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, orderId)).orderBy(asc(paymentAttempts.attemptNo)),
    events: () => db.select().from(paymentEvents).orderBy(asc(paymentEvents.receivedAt)),
    orderEvents: (orderId) => db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.createdAt)),
    refunds: (orderId) => db.select().from(refunds).where(eq(refunds.orderId, orderId)).orderBy(asc(refunds.createdAt)),
    bankVerifications: (orderId) => db.select().from(bankVerifications).where(eq(bankVerifications.orderId, orderId)),
    audit: (action) => db.select().from(auditLog).where(eq(auditLog.action, action)),
    outbox: (type) => db.select().from(outbox).where(eq(outbox.type, type)),
  };
}
