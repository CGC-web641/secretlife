import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError } from "@/server/lib/errors";
import { createCustomerHarness, type CustomerHarness, type TestCustomer } from "@/server/modules/customers/__tests__/customer-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let h: CustomerHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = createCustomerHarness(testDb.db);
});

async function orderFor(customer: TestCustomer, minutesLater: number) {
  h.c.ports.clock.advance(minutesLater * 60_000);
  return h.f.makeOrder({ customer: await h.row(customer), createdAt: h.c.ports.clock.now() });
}

describe("my orders", () => {
  it("shows a customer only their own orders, newest first, with pagination", async () => {
    const me = await h.customer();
    const someoneElse = await h.customer();
    const first = await orderFor(me, 1);
    await orderFor(someoneElse, 1);
    const second = await orderFor(me, 1);
    const third = await orderFor(me, 1);

    const service = h.c.orders.customerOrders;
    const page1 = await service.listMyOrders(h.customerRc(me), { limit: 2 });
    expect(page1.items.map((o) => o.number)).toEqual([third.number, second.number]);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = await service.listMyOrders(h.customerRc(me), { limit: 2, cursor: page1.nextCursor ?? undefined });
    expect(page2.items.map((o) => o.number)).toEqual([first.number]);
    expect(page2.nextCursor).toBeNull();
    expect((await service.latestOrder(h.customerRc(me)))?.number).toBe(third.number);
  });

  it("gives another customer's order number the same 404 as a number that doesn't exist", async () => {
    const me = await h.customer();
    const theirs = await orderFor(await h.customer(), 1);
    const notMine = await h.c.orders.customerOrders.getMyOrder(h.customerRc(me), theirs.number).catch((e: unknown) => e);
    const missing = await h.c.orders.customerOrders.getMyOrder(h.customerRc(me), "SL999999").catch((e: unknown) => e);
    expect(notMine).toBeInstanceOf(NotFoundError);
    expect(missing).toBeInstanceOf(NotFoundError);
    expect((notMine as Error).message).toBe((missing as Error).message);
  });

  it("shows the order's items, timeline and payment breakdown to its owner", async () => {
    const me = await h.customer();
    const order = await orderFor(me, 1);
    const detail = await h.c.orders.customerOrders.getMyOrder(h.customerRc(me), order.number);
    expect(detail).toMatchObject({ number: order.number, totalCents: order.totalCents, payment: { totalCents: order.totalCents } });
    expect(detail.items.length).toBeGreaterThan(0);
    expect(Array.isArray(detail.timeline)).toBe(true);
  });

  it("has no latest order for a new customer", async () => {
    expect(await h.c.orders.customerOrders.latestOrder(h.customerRc(await h.customer()))).toBeNull();
  });
});
