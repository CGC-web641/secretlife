import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orderItems } from "@/server/db/schema";
import { ConflictError, ForbiddenError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createOrdersHarness, type OrdersHarness } from "./orders-harness";

// The "Ready to ship" button (ADR 0033).

let testDb: TestDb;
let h: OrdersHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createOrdersHarness(testDb.db);
});

const ready = (orderId: string, rc = h.designer) => h.c.orders.shipping.markReady(rc, { orderId });
async function wallArtOrder(stage: "new" | "designing" | "awaiting_payment") {
  const order = await h.order({ stage });
  await testDb.db.update(orderItems).set({ kind: "wall_art" }).where(eq(orderItems.orderId, order.id));
  return order;
}

describe("markReady", () => {
  it("needs every production step, then tells the customer the courier gets it in 2–3 days", async () => {
    const order = await h.order({ stage: "production" });
    await expect(ready(order.id)).rejects.toThrow(ValidationError);
    await h.tick(order.id);
    expect(await ready(order.id)).toEqual({ orderId: order.id, number: order.number, stage: "ready_to_ship" });
    expect((await h.events(order.id)).at(-1)).toMatchObject({ type: "order.ready_to_ship", actorType: "admin" });
    expect(await h.audit("order.ready_to_ship")).toHaveLength(1);
    await h.c.jobs.runner.runJob("outbox");
    const email = h.c.ports.email.sent.find((m) => m.subject === `Your order #${order.number} is ready`);
    expect(email?.text).toContain("It will be handed to our courier within the next 2–3 days.");
    const mine = await h.c.orders.customerOrders.getMyOrder(h.customer, order.number);
    expect(mine).toMatchObject({ stage: "ready_to_ship" });
    expect(mine.timeline.map((e) => e.type)).toContain("order.ready_to_ship");
  });

  it.each(["new", "designing"] as const)("goes straight from %s for an order with only wall art", async (stage) => {
    const order = await wallArtOrder(stage);
    expect((await h.c.orders.query.get(h.owner, { orderId: order.id })).allowedNextStages).toContain("ready_to_ship");
    await expect(ready(order.id)).resolves.toMatchObject({ stage: "ready_to_ship" });
  });

  it.each(["new", "designing", "proof_sent"] as const)("refuses a personalised order that is still %s, and doesn't offer the button", async (stage) => {
    const order = await h.order({ stage });
    expect((await h.c.orders.query.get(h.owner, { orderId: order.id })).allowedNextStages).not.toContain("ready_to_ship");
    await expect(ready(order.id)).rejects.toThrow(ConflictError);
  });

  it("refuses an unpaid order and a second click", async () => {
    await expect(ready((await wallArtOrder("awaiting_payment")).id)).rejects.toThrow(ConflictError);
    const order = await wallArtOrder("new");
    await ready(order.id);
    await expect(ready(order.id)).rejects.toThrow(ConflictError);
    expect(await h.outbox("order.ready_to_ship")).toHaveLength(1);
  });

  it("is for staff only", async () => {
    const order = await wallArtOrder("new");
    await expect(ready(order.id, h.anonymous)).rejects.toThrow(UnauthorizedError);
    await expect(ready(order.id, h.customer)).rejects.toSatisfy((e) => e instanceof ForbiddenError || e instanceof UnauthorizedError);
  });

  it("can then be shipped without the checklist, or cancelled by the owner", async () => {
    const shipped = await wallArtOrder("new");
    await ready(shipped.id);
    await expect(h.c.orders.shipping.ship(h.designer, { orderId: shipped.id, courier: "Koombiyo", tracking: "KB55120934", notifyCustomer: true })).resolves.toMatchObject({ stage: "shipped" });
    const cancelled = await wallArtOrder("new");
    await ready(cancelled.id);
    await expect(h.c.orders.workflow.cancel(h.owner, { orderId: cancelled.id, reason: "Damaged" })).resolves.toMatchObject({ stage: "cancelled" });
  });
});
