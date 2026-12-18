import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCheckoutHarness, type CheckoutHarness } from "./checkout-harness";

let testDb: TestDb;
let h: CheckoutHarness;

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

describe("createOrder idempotency", () => {
  it("returns the same order for the same key, with one row and one outbox message", async () => {
    const input = h.input([await h.line()], { paymentMethod: "bank" });
    const first = await h.c.checkout.orders.createOrder(h.rc, input, h.cart);
    const second = await h.c.checkout.orders.createOrder(h.rc, input, h.cart);
    expect(second).toEqual(first);
    expect(await h.orders()).toHaveLength(1);
    expect(await h.outbox("order.received")).toHaveLength(1);
    expect(await h.audit("order.created")).toHaveLength(1);
  });

  it("replays without counting against the rate limits", async () => {
    const input = h.input([await h.line()]);
    for (let i = 0; i < 12; i++) await h.c.checkout.orders.createOrder(h.rc, input, h.cart);
    expect(await h.orders()).toHaveLength(1);
  });

  it("gives one order for two parallel calls with the same key", async () => {
    const input = h.input([await h.line()]);
    const [a, b] = await Promise.all([
      h.c.checkout.orders.createOrder(h.rc, input, h.cart),
      h.c.checkout.orders.createOrder(h.rc, input, h.cart),
    ]);
    expect(a).toEqual(b);
    expect(await h.orders()).toHaveLength(1);
    expect(await h.outbox("order.received")).toHaveLength(1);
  });

  it("refuses another customer's key without revealing the order", async () => {
    const input = h.input([await h.line()]);
    await h.c.checkout.orders.createOrder(h.rc, input, h.cart);
    await expect(h.c.checkout.orders.createOrder(await h.otherCustomer(), input, h.cart)).rejects.toBeInstanceOf(ConflictError);
    expect(await h.orders()).toHaveLength(1);
  });
});
