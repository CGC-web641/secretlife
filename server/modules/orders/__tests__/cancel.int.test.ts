import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createOrdersHarness, type OrdersHarness } from "./orders-harness";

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

const cancel = (orderId: string, reason = "Customer asked to cancel", rc = h.owner) => h.c.orders.workflow.cancel(rc, { orderId, reason });

describe("cancel", () => {
  it("is for the owner only: a designer gets 403 and nothing changes", async () => {
    const order = await h.order();
    await expect(cancel(order.id, "Customer asked to cancel", h.designer)).rejects.toThrow(ForbiddenError);
    expect((await h.orderRow(order.id)).stage).toBe("new");
    expect(await h.audit("authz.denied")).toHaveLength(1);
  });

  it("needs a reason", async () => {
    const order = await h.order();
    await expect(cancel(order.id, " ")).rejects.toThrow(ValidationError);
  });

  it("suggests a refund for a paid order, and not for an unpaid one", async () => {
    const paid = await h.order({ paymentStatus: "paid" });
    expect(await cancel(paid.id)).toEqual({ orderId: paid.id, number: paid.number, stage: "cancelled", refundSuggested: true });
    const unpaid = await h.order({ stage: "awaiting_payment", paymentStatus: "pending" });
    expect(await cancel(unpaid.id)).toMatchObject({ refundSuggested: false });
    expect((await h.outbox("order.cancelled")).map((m) => m.payload["refundSuggested"])).toEqual([true, false]);
  });

  it("marks the order's uploads for deletion in 7 days", async () => {
    const order = await h.order({ stage: "designing" });
    const [photo] = await h.photos(order, 1);
    await cancel(order.id);
    expect((await h.upload(photo ?? "")).deleteAfter).toEqual(new Date(h.c.ports.clock.now().getTime() + 7 * 24 * 60 * 60_000));
  });

  it("can't cancel a shipped or already cancelled order", async () => {
    const shipped = await h.order({ stage: "shipped" });
    await expect(cancel(shipped.id)).rejects.toThrow(ConflictError);
    const cancelled = await h.order({ stage: "cancelled" });
    await expect(cancel(cancelled.id)).rejects.toThrow(ConflictError);
    expect(await h.outbox("order.cancelled")).toEqual([]);
  });

  it("records the reason on the order and the timeline, not in the audit log", async () => {
    const order = await h.order();
    await cancel(order.id, "Duplicate order, phone 0771234567");
    expect((await h.events(order.id))[0]).toMatchObject({ type: "order.cancelled", data: { reason: "Duplicate order, phone 0771234567" } });
    expect(JSON.stringify((await h.audit("order.cancelled"))[0]?.details)).not.toContain("0771234567");
  });
});
