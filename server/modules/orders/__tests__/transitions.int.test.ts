import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError } from "@/server/lib/errors";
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

describe("stage transitions", () => {
  it("starts the design: new → designing, with an event, an audit row and no customer message", async () => {
    const order = await h.order();
    expect(await h.c.orders.workflow.startDesign(h.designer, { orderId: order.id })).toEqual({ orderId: order.id, number: order.number, stage: "designing" });
    expect((await h.orderRow(order.id)).stage).toBe("designing");
    expect(await h.events(order.id)).toEqual([expect.objectContaining({ type: "order.design_started", actorType: "admin" })]);
    expect((await h.audit("order.design_started"))[0]).toMatchObject({ entityId: order.id, details: { number: order.number, from: "new", to: "designing" } });
    expect(await h.c.ports.db.query.outbox.findMany()).toEqual([]);
  });

  it("records changes the customer asked for on WhatsApp: proof_sent → designing with the note", async () => {
    const order = await h.order({ stage: "proof_sent" });
    await h.c.orders.workflow.recordChangesRequested(h.designer, { orderId: order.id, note: "Make the names a little bigger please" });
    expect((await h.orderRow(order.id)).stage).toBe("designing");
    expect((await h.events(order.id))[0]).toMatchObject({ type: "proof.changes_recorded", data: { note: "Make the names a little bigger please", source: "staff" } });
    // Free text stays out of the audit log.
    expect(JSON.stringify((await h.audit("proof.changes_recorded"))[0]?.details)).not.toContain("bigger");
  });

  it("records an approval received on WhatsApp: proof_sent → production with the evidence", async () => {
    const order = await h.order({ stage: "proof_sent" });
    await h.c.orders.workflow.recordApprovalReceived(h.owner, { orderId: order.id, evidenceNote: "Approved on WhatsApp 10 Dec, 9:14" });
    expect((await h.orderRow(order.id)).stage).toBe("production");
    expect((await h.events(order.id))[0]).toMatchObject({ type: "proof.approval_recorded", data: { evidenceNote: "Approved on WhatsApp 10 Dec, 9:14" } });
  });

  it("ships: production → shipped with an order.shipped message for the customer", async () => {
    const order = await h.order({ stage: "production" });
    await h.tick(order.id);
    await h.c.orders.shipping.ship(h.designer, { orderId: order.id, courier: "Domex", tracking: "DX-123456", notifyCustomer: true });
    expect((await h.orderRow(order.id)).stage).toBe("shipped");
    expect(await h.outbox("order.shipped")).toEqual([expect.objectContaining({ payload: { orderId: order.id, number: order.number, courier: "Domex", tracking: "DX-123456" } })]);
  });

  it("cancels: any open stage → cancelled with an order.cancelled message", async () => {
    const order = await h.order({ stage: "designing" });
    await h.c.orders.workflow.cancel(h.owner, { orderId: order.id, reason: "Customer asked to cancel" });
    expect(await h.orderRow(order.id)).toMatchObject({ stage: "cancelled", cancelledReason: "Customer asked to cancel" });
    expect(await h.outbox("order.cancelled")).toHaveLength(1);
  });

  it("lets one of two simultaneous Start design clicks win and tells the other to refresh", async () => {
    const order = await h.order();
    const results = await Promise.allSettled([
      h.c.orders.workflow.startDesign(h.designer, { orderId: order.id }),
      h.c.orders.workflow.startDesign(h.owner, { orderId: order.id }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect(rejected?.status === "rejected" && rejected.reason).toBeInstanceOf(ConflictError);
    expect((rejected as PromiseRejectedResult).reason.message).toBe("Order was updated by someone else, refresh");
    expect(await h.events(order.id)).toHaveLength(1);
  });

  it("refuses a change from a stale stage", async () => {
    const order = await h.order({ stage: "designing" });
    await expect(h.c.orders.workflow.startDesign(h.designer, { orderId: order.id })).rejects.toThrow(ConflictError);
    await expect(h.c.orders.workflow.recordApprovalReceived(h.designer, { orderId: order.id, evidenceNote: "Said yes on the phone" })).rejects.toThrow(ConflictError);
    expect((await h.orderRow(order.id)).stage).toBe("designing");
  });

  it("refuses when the row changed between reading and writing (conditional UPDATE)", async () => {
    const order = await h.order();
    const stale = { id: order.id, number: order.number, stage: "new" as const };
    await h.c.orders.workflow.startDesign(h.designer, { orderId: order.id });
    await expect(
      h.c.ports.tx.run((tx) => h.c.orders.transitions.move(tx, h.owner, { order: stale, from: "new", to: "cancelled", event: "order.cancelled", cancelledReason: "x" })),
    ).rejects.toThrow(ConflictError);
  });

  it("lets the proofs module move an order for the customer, but never past the table", async () => {
    const order = await h.order({ stage: "proof_sent" });
    const ref = { id: order.id, number: order.number, stage: "proof_sent" as const };
    await h.c.ports.tx.run((tx) => h.c.orders.transitions.move(tx, h.customer, { order: ref, from: "proof_sent", to: "production", event: "proof.approved" }));
    expect((await h.orderRow(order.id)).stage).toBe("production");
    const other = await h.order();
    const otherRef = { id: other.id, number: other.number, stage: "new" as const };
    await expect(h.c.ports.tx.run((tx) => h.c.orders.transitions.move(tx, h.customer, { order: otherRef, from: "new", to: "designing", event: "x.y" }))).rejects.toThrow(ForbiddenError);
  });
});
