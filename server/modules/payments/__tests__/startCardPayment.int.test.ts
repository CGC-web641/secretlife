import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orders, paymentAttempts, productSizes } from "@/server/db/schema";
import { ConflictError, NotFoundError, RateLimitedError, UnauthorizedError } from "@/server/lib/errors";
import { createCheckoutHarness, type CheckoutHarness } from "@/server/modules/checkout/__tests__/checkout-harness";
import { createTestContainer, TEST_PAYHERE_CONFIG } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { nodeMd5 } from "./payments-harness";

let testDb: TestDb;
let h: CheckoutHarness;
const HOUR = 3_600_000;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCheckoutHarness(testDb.db);
});

async function placeCardOrder(overrides: Parameters<CheckoutHarness["input"]>[1] = {}) {
  const input = h.input([await h.line({ priceCents: 549_000 })], { paymentMethod: "card", ...overrides });
  const result = await h.c.checkout.orders.createOrder(h.rc, input, h.cart);
  const [order] = await h.orders();
  if (!order) throw new Error("no order");
  return { result, order, input };
}

const setPayment = (id: string, paymentStatus: "failed" | "paid" | "cancelled" | "expired" | "pending", extra: Partial<typeof orders.$inferInsert> = {}) =>
  testDb.db.update(orders).set({ paymentStatus, ...extra }).where(eq(orders.id, id));

const attempts = () => testDb.db.select().from(paymentAttempts).orderBy(asc(paymentAttempts.attemptNo));

const expectedHash = (orderId: string, amount: string) =>
  nodeMd5(`${TEST_PAYHERE_CONFIG.merchantId}${orderId}${amount}LKR${nodeMd5(TEST_PAYHERE_CONFIG.merchantSecret)}`);

describe("startCardPayment (through createOrder)", () => {
  it("creates attempt 1 and returns exactly PayHere's checkout fields", async () => {
    const { result, order } = await placeCardOrder();
    const id = `${order.number}-1`;
    expect(result.next).toEqual({
      type: "payhere",
      url: "https://sandbox.payhere.lk/pay/checkout",
      fields: {
        merchant_id: TEST_PAYHERE_CONFIG.merchantId,
        return_url: `https://shop.secretlife.test/checkout/complete?order=${order.number}`,
        cancel_url: `https://shop.secretlife.test/checkout?resume=${order.number}`,
        notify_url: "https://shop.secretlife.test/api/payhere/notify",
        order_id: id,
        items: "Classic Photo Frame",
        currency: "LKR",
        amount: "5890.00",
        first_name: "Nimali",
        last_name: "Perera",
        email: order.contactEmail,
        phone: "0771234567",
        address: "45/2, Temple Road",
        city: "Nugegoda",
        country: "Sri Lanka",
        hash: expectedHash(id, "5890.00"),
      },
    });
  });

  it("stores the attempt with the exact amount string sent to PayHere", async () => {
    const { order } = await placeCardOrder();
    const [attempt] = await attempts();
    expect(attempt).toMatchObject({ attemptNo: 1, payhereOrderId: `${order.number}-1`, amountCents: 589_000, amountStr: "5890.00", currency: "LKR", status: "pending", payherePaymentId: null });
  });

  it("uses a single-word name for both first and last name (PayHere requires both)", async () => {
    const { result } = await placeCardOrder({ contactName: "Nimali" });
    expect(result.next).toMatchObject({ fields: { first_name: "Nimali", last_name: "Nimali" } });
  });

  it("never puts the merchant secret (or its hash) in the fields", async () => {
    const { result } = await placeCardOrder();
    const json = JSON.stringify(result.next);
    expect(json).not.toContain(TEST_PAYHERE_CONFIG.merchantSecret);
    expect(json).not.toContain(nodeMd5(TEST_PAYHERE_CONFIG.merchantSecret));
  });

  it("answers an idempotent replay with the same form and no second attempt", async () => {
    const { result, input } = await placeCardOrder();
    const again = await h.c.checkout.orders.createOrder(h.rc, input, h.cart);
    expect(again.next).toEqual(result.next);
    expect(await attempts()).toHaveLength(1);
  });

  it("sends a replay to the order page once the attempt is no longer open", async () => {
    const { order, input } = await placeCardOrder();
    await testDb.db.update(paymentAttempts).set({ status: "failed" });
    expect((await h.c.checkout.orders.createOrder(h.rc, input, h.cart)).next).toEqual({ type: "redirect", url: `/account/orders/${order.number}` });
  });

  it("waits on the account page when PayHere isn't configured (local development)", async () => {
    const c = createTestContainer(testDb.db, { payhereConfig: null });
    const input = h.input([await h.line()], { paymentMethod: "card" });
    const result = await c.checkout.orders.createOrder(h.rc, input, h.cart);
    expect(result.next).toEqual({ type: "redirect", url: `/account/orders/${result.orderNumber}` });
  });
});

describe("retryCardPayment", () => {
  it("creates attempt 2 with a new id for the same stored total after a failure", async () => {
    const { order } = await placeCardOrder();
    await setPayment(order.id, "failed");
    const form = await h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number });
    expect(form.fields).toMatchObject({ order_id: `${order.number}-2`, amount: "5890.00", hash: expectedHash(`${order.number}-2`, "5890.00"), items: `Secret Life order ${order.number}` });
    const rows = await attempts();
    expect(rows.map((a) => a.attemptNo)).toEqual([1, 2]);
    expect(rows[1]?.id).not.toBe(rows[0]?.id);
    expect(await h.audit("payment.retry_started")).toHaveLength(1);
  });

  it("never re-prices: a catalogue price change doesn't affect the retry", async () => {
    const { order } = await placeCardOrder();
    await testDb.db.update(productSizes).set({ priceCents: 999_900 });
    await setPayment(order.id, "cancelled");
    expect((await h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number })).fields["amount"]).toBe("5890.00");
  });

  it("gives an expired order another 24 hours", async () => {
    const { order } = await placeCardOrder();
    h.c.ports.clock.advance(30 * HOUR);
    await setPayment(order.id, "expired");
    await h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number });
    const [row] = await testDb.db.select().from(orders).where(eq(orders.id, order.id));
    expect(row?.expiresAt?.getTime()).toBe(h.c.ports.clock.now().getTime() + 24 * HOUR);
  });

  it("refuses a paid, pending or cancelled order", async () => {
    const { order } = await placeCardOrder();
    const retry = () => h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number });
    await expect(retry()).rejects.toThrow(ConflictError);
    await setPayment(order.id, "paid");
    await expect(retry()).rejects.toThrow(ConflictError);
    await setPayment(order.id, "failed", { stage: "cancelled", cancelledReason: "Customer request" });
    await expect(retry()).rejects.toThrow(ConflictError);
  });

  it("answers 404 for someone else's order or a non-card order, and 401 when signed out", async () => {
    const { order } = await placeCardOrder();
    await setPayment(order.id, "failed");
    await expect(h.c.payments.card.retryCardPayment(await h.otherCustomer(), { orderNumber: order.number })).rejects.toThrow(NotFoundError);
    await expect(h.c.payments.card.retryCardPayment(h.c.rc, { orderNumber: order.number })).rejects.toThrow(UnauthorizedError);
    await testDb.db.update(orders).set({ paymentMethod: "bank" }).where(eq(orders.id, order.id));
    await expect(h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number })).rejects.toThrow(NotFoundError);
  });

  it("allows 5 retries an hour per order", async () => {
    const { order } = await placeCardOrder();
    await setPayment(order.id, "failed");
    for (let i = 0; i < 5; i++) await h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number });
    await expect(h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number })).rejects.toThrow(RateLimitedError);
  });
});
