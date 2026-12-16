import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createProofsHarness, type ProofsHarness } from "./proofs-harness";

let testDb: TestDb;
let h: ProofsHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createProofsHarness(testDb.db);
});

describe("staff-recorded decisions (prompt 09 actions)", () => {
  it("recordApprovalReceived marks the current proof approved by staff, with the evidence note", async () => {
    const order = await h.order();
    const sent = await h.send(order);
    await h.c.orders.workflow.recordApprovalReceived(h.designer, { orderId: order.id, evidenceNote: "Replied Approved on WhatsApp at 3:10 pm" });
    expect((await h.proofRows(order.id))[0]).toMatchObject({ decision: "approved", decidedByType: "staff", evidenceNote: "Replied Approved on WhatsApp at 3:10 pm", customerNote: null });
    expect((await h.orderRow(order.id)).stage).toBe("production");
    await expect(h.c.proofs.decisions.decideByToken(h.customer, { token: await h.tokenOf(sent.proofId), decision: "approved" })).rejects.toThrow(ConflictError);
    expect(await h.outbox("proof.approved")).toEqual([]);
  });

  it("recordChangesRequested marks it changes_requested and counts as a revision", async () => {
    const order = await h.order();
    await h.send(order);
    await h.c.orders.workflow.recordChangesRequested(h.designer, { orderId: order.id, note: "Customer wants a warmer tone." });
    expect((await h.proofRows(order.id))[0]).toMatchObject({ decision: "changes_requested", decidedByType: "staff", evidenceNote: "Customer wants a warmer tone." });
    const [listed] = await h.c.proofs.sending.listForOrder(h.owner, { orderId: order.id });
    expect(listed).toMatchObject({ decidedBy: "staff", note: "Customer wants a warmer tone." });
  });

  it("works for an order whose proof was sent outside the site (no proof row)", async () => {
    const order = await h.order({ stage: "proof_sent" });
    await h.c.orders.workflow.recordApprovalReceived(h.owner, { orderId: order.id, evidenceNote: "Approved by phone" });
    expect((await h.orderRow(order.id)).stage).toBe("production");
    expect(await h.proofRows(order.id)).toEqual([]);
  });

  it("rolls back the proof decision when the stage change loses a race", async () => {
    const order = await h.order();
    await h.send(order);
    await h.c.orders.workflow.cancel(h.owner, { orderId: order.id, reason: "Customer cancelled" });
    await expect(h.c.orders.workflow.recordApprovalReceived(h.designer, { orderId: order.id, evidenceNote: "Approved by phone" })).rejects.toThrow(ConflictError);
    expect((await h.proofRows(order.id))[0]?.decision).toBe("pending");
  });
});
