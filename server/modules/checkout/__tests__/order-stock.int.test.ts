import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orderItems, orders, products } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, ValidationError } from "@/server/lib/errors";
import { HOUR_MS } from "@/server/lib/time";
import { signedNotify } from "@/server/modules/payments/__tests__/payments-harness";
import { testRequestContext } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCheckoutHarness, type CheckoutHarness } from "./checkout-harness";

// ADR 0033: an order takes wall art off the stock, and gives it back when it is cancelled or not paid in time.

let testDb: TestDb;
let h: CheckoutHarness;
let owner: RequestContext;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCheckoutHarness(testDb.db);
  owner = testRequestContext({ type: "admin", id: (await h.f.makeAdmin({ role: "owner" })).id as AdminUserId, role: "owner" });
});

async function print(stockQuantity: number | null) {
  const { product, size, colour } = await h.product({ kind: "wall_art", photoSlots: 0, textFields: [], name: "Sage Print", stockQuantity });
  const line = (qty: number) => ({ productId: product.id, sizeId: size.id, colourId: colour.id, qty, photoUploadIds: [], personalisation: {} });
  const left = async () => (await testDb.db.select({ n: products.stockQuantity }).from(products).where(eq(products.id, product.id)))[0]?.n;
  return { id: product.id, line, left };
}
type Print = Awaited<ReturnType<typeof print>>;

const create = (lines: ReturnType<Print["line"]>[], method: "card" | "bank" = "bank", rc = h.rc) =>
  h.c.checkout.orders.createOrder(rc, h.input(lines, { paymentMethod: method }), h.cart);
const errorOf = (work: Promise<unknown>) => work.then(() => null, (e: unknown) => e as ValidationError);
async function placed(lines: ReturnType<Print["line"]>[], method: "card" | "bank" = "bank") {
  const { orderNumber } = await create(lines, method);
  const [row] = await testDb.db.select().from(orders).where(eq(orders.number, orderNumber));
  if (!row) throw new Error("no order");
  return row;
}
const rowOf = async (id: string) => (await testDb.db.select().from(orders).where(eq(orders.id, id)))[0];
const heldBy = async (orderId: string) => (await testDb.db.select().from(orderItems).where(eq(orderItems.orderId, orderId))).map((i) => i.stockTaken);
const expire = () => h.c.jobs.runner.runJob("expire-orders");
const setLeft = (p: Print, stockQuantity: number | null) => testDb.db.update(products).set({ stockQuantity }).where(eq(products.id, p.id));

async function notify(number: string, statusCode: string, attempt = 1) {
  const [order] = await testDb.db.select().from(orders).where(eq(orders.number, number));
  const amount = ((order?.totalCents ?? 0) / 100).toFixed(2);
  return h.c.payments.notify.handle(testRequestContext({ type: "payhere" }), signedNotify({ orderId: `${number}-${attempt}`, amount, statusCode, paymentId: `3200${attempt}${statusCode.replace("-", "9")}` }));
}

describe("placing an order", () => {
  it("lowers the quantity and records what the order holds; frames and uncounted prints hold nothing", async () => {
    const counted = await print(5);
    const uncounted = await print(null);
    const frame = await h.line();
    const order = await placed([counted.line(2), uncounted.line(3), { ...frame, personalisation: { names: "A & B" } } as never]);
    expect(await counted.left()).toBe(3);
    expect(await uncounted.left()).toBeNull();
    expect((await heldBy(order.id)).toSorted()).toEqual([2, null, null]);
  });

  it("refuses more than is left and changes nothing", async () => {
    const p = await print(3);
    expect((await errorOf(create([p.line(4)])))?.fieldErrors).toEqual({ "items.0.qty": ["Only 3 of Sage Print left. Lower the quantity to continue."] });
    expect(await p.left()).toBe(3);
    expect(await h.orders()).toEqual([]);
  });

  it("counts lines of the same print together", async () => {
    const p = await print(3);
    expect((await errorOf(create([p.line(2), p.line(2)])))?.fieldErrors).toEqual({ "items.1.qty": ["Only 1 of Sage Print left. Lower the quantity to continue."] });
    expect((await errorOf(create([p.line(3), p.line(1)])))?.fieldErrors?.["items.1.qty"]?.[0]).toContain("no more of Sage Print");
    await create([p.line(2), p.line(1)]);
    expect(await p.left()).toBe(0);
  });

  it("sells the last piece once, then shows sold out", async () => {
    const p = await print(1);
    const other = await h.otherCustomer();
    const results = await Promise.allSettled([create([p.line(1)]), create([p.line(1)], "bank", other)]);
    expect(results.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(await p.left()).toBe(0);
    expect((await errorOf(create([p.line(1)])))?.fieldErrors).toHaveProperty(["items.0.productId"]);
  });

  it("takes the pieces once when the same checkout is sent twice", async () => {
    const p = await print(5);
    const input = h.input([p.line(2)]);
    await h.c.checkout.orders.createOrder(h.rc, input, h.cart);
    await h.c.checkout.orders.createOrder(h.rc, input, h.cart);
    expect(await p.left()).toBe(3);
  });
});

describe("giving stock back", () => {
  it("returns the pieces when the owner cancels, and skips a print that is no longer counted", async () => {
    const [p, q] = [await print(5), await print(5)];
    const order = await placed([p.line(2), q.line(2)]);
    await setLeft(q, null);
    await h.c.orders.workflow.cancel(owner, { orderId: order.id, reason: "Customer asked" });
    expect(await p.left()).toBe(5);
    expect(await q.left()).toBeNull();
    expect(await heldBy(order.id)).toEqual([0, 0]);
  });

  it("returns them once when an unpaid order expires, and keeps a paid order's", async () => {
    const p = await print(5);
    await placed([p.line(2)]);
    const paid = await placed([p.line(1)], "card");
    await notify(paid.number, "2");
    h.c.ports.clock.advance(80 * HOUR_MS);
    await expire();
    await expire();
    expect(await p.left()).toBe(4);
  });

  it("returns them when a card payment failed and wasn't repeated in time", async () => {
    const p = await print(5);
    const order = await placed([p.line(2)], "card");
    await notify(order.number, "-2");
    await expire();
    expect(await p.left()).toBe(3);
    h.c.ports.clock.advance(25 * HOUR_MS);
    expect(await expire()).toMatchObject({ stats: { expired: 0, stockReturned: 1 } });
    expect(await p.left()).toBe(5);
    expect((await h.events()).map((e) => e.type)).toContain("order.stock_returned");
  });

  it("returns them when a payment is charged back before shipping", async () => {
    const p = await print(5);
    const order = await placed([p.line(2)], "card");
    await notify(order.number, "2");
    await notify(order.number, "-3");
    expect(await rowOf(order.id)).toMatchObject({ stage: "cancelled" });
    expect(await p.left()).toBe(5);
  });
});

describe("paying after the stock went back", () => {
  async function lapsedCardOrder(p: Print, qty: number) {
    const order = await placed([p.line(qty)], "card");
    h.c.ports.clock.advance(25 * HOUR_MS);
    await expire();
    return order;
  }

  it("takes the pieces again for a late payment", async () => {
    const p = await print(5);
    const order = await lapsedCardOrder(p, 2);
    expect(await p.left()).toBe(5);
    await notify(order.number, "2");
    expect(await p.left()).toBe(3);
    expect(await rowOf(order.id)).toMatchObject({ paymentStatus: "paid", needsReview: false });
  });

  it("flags a late payment for review when the pieces are gone, and keeps what was left", async () => {
    const p = await print(3);
    const order = await lapsedCardOrder(p, 2);
    await setLeft(p, 1);
    await notify(order.number, "2");
    expect(await rowOf(order.id)).toMatchObject({ paymentStatus: "paid", needsReview: true });
    expect((await h.outbox("alert.payment_review"))[0]?.payload).toMatchObject({ reason: "paid_but_out_of_stock" });
    expect([await p.left(), await heldBy(order.id)]).toEqual([0, [1]]);
  });

  it("holds the pieces again on a retry for another 24 hours, and refuses it when they are gone", async () => {
    const p = await print(3);
    const order = await lapsedCardOrder(p, 2);
    await setLeft(p, 1);
    await expect(h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number })).rejects.toThrow(ConflictError);
    expect(await p.left()).toBe(1);
    await setLeft(p, 3);
    await h.c.payments.card.retryCardPayment(h.rc, { orderNumber: order.number });
    expect(await p.left()).toBe(1);
    await expire();
    expect(await p.left()).toBe(1);
    h.c.ports.clock.advance(25 * HOUR_MS);
    await expire();
    expect(await p.left()).toBe(3);
  });

  it("does the same for a bank transfer verified late", async () => {
    const p = await print(2);
    const order = await placed([p.line(2)]);
    h.c.ports.clock.advance(80 * HOUR_MS);
    await expire();
    await setLeft(p, 0);
    const uploadId = (await h.f.makeUpload({ purpose: "slip", ownerType: "order", ownerRef: order.id })).id;
    await h.c.payments.offline.submitBankSlip(h.rc, { orderNumber: order.number, uploadId });
    await h.c.payments.offline.verifyBankPayment(owner, { orderNumber: order.number, bankRef: "REF-1234" });
    expect(await rowOf(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new", needsReview: true });
  });
});
