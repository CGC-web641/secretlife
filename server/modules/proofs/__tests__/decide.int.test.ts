import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, GoneError, NotFoundError, RateLimitedError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { testRequestContext } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createProofsHarness, type ProofsHarness } from "./proofs-harness";

let testDb: TestDb;
let h: ProofsHarness;
const DAY = 24 * 60 * 60_000;
const CHANGES = "Please make the names larger and warmer.";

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

async function sentProof() {
  const order = await h.order();
  const sent = await h.send(order);
  return { order, sent, token: await h.tokenOf(sent.proofId) };
}
const decide = (token: string, decision: "approved" | "changes_requested", note?: string, rc = h.customer) =>
  h.c.proofs.decisions.decideByToken(rc, { token, decision, ...(note === undefined ? {} : { note }) });

describe("decideByToken", () => {
  it("approve: order to production, decision recorded with the IP, event, audit and a studio message", async () => {
    const { order, sent, token } = await sentProof();
    expect(await decide(token, "approved")).toEqual({ orderNumber: order.number, decision: "approved", stage: "production", extraRevision: false });
    expect((await h.orderRow(order.id)).stage).toBe("production");
    expect((await h.proofRows(order.id))[0]).toMatchObject({ decision: "approved", decidedIp: "203.0.113.10", decidedByType: "customer", decidedById: h.customerRow.id, customerNote: null });
    expect((await h.events(order.id)).at(-1)).toMatchObject({ type: "proof.approved", actorType: "customer", data: { proofId: sent.proofId, version: 1 } });
    expect((await h.audit("proof.approved"))[0]).toMatchObject({ actorType: "customer" });
    expect((await h.outbox("proof.approved"))[0]?.payload).toEqual({ proofId: sent.proofId, orderId: order.id, number: order.number, version: 1 });
  });

  it("changes: needs a note of at least 10 characters", async () => {
    const { order, token } = await sentProof();
    await expect(decide(token, "changes_requested")).rejects.toThrow(ValidationError);
    await expect(decide(token, "changes_requested", "Bigger")).rejects.toThrow(ValidationError);
    expect((await h.orderRow(order.id)).stage).toBe("proof_sent");
  });

  it("changes: back to design with the note, and the revision count goes up", async () => {
    const { order, token } = await sentProof();
    expect(await decide(token, "changes_requested", CHANGES)).toMatchObject({ stage: "designing", extraRevision: false });
    expect((await h.orderRow(order.id)).stage).toBe("designing");
    expect((await h.proofRows(order.id))[0]).toMatchObject({ decision: "changes_requested", customerNote: CHANGES });
    expect((await h.events(order.id)).at(-1)).toMatchObject({ type: "proof.changes_requested", data: { note: CHANGES } });
    expect(await h.outbox("proof.changes_requested")).toHaveLength(1);
    expect(await h.c.proofs.decisions.currentForOrder(h.customer, order.number)).toMatchObject({ revisionsUsed: 1 });
  });

  it("refuses a second decision (409) and leaves the first in place", async () => {
    const { order, token } = await sentProof();
    await decide(token, "approved");
    await expect(decide(token, "changes_requested", CHANGES)).rejects.toThrow(ConflictError);
    expect((await h.proofRows(order.id))[0]?.decision).toBe("approved");
  });

  it("refuses an older version (409)", async () => {
    const { order, token } = await sentProof();
    await h.c.orders.workflow.recordChangesRequested(h.designer, { orderId: order.id, note: "Customer wants a warmer tone." });
    await h.send(order);
    await expect(decide(token, "approved")).rejects.toThrow(ConflictError);
  });

  it("refuses when the order isn't in proof_sent any more (cancelled): 409", async () => {
    const { order, token } = await sentProof();
    await h.c.orders.workflow.cancel(h.owner, { orderId: order.id, reason: "Customer cancelled" });
    await expect(decide(token, "approved")).rejects.toThrow(ConflictError);
    expect((await h.proofRows(order.id))[0]?.decision).toBe("pending");
  });

  it("refuses an expired link with 410, others' links with 404, and needs a session", async () => {
    const { token } = await sentProof();
    await expect(decide(token, "approved", undefined, h.other)).rejects.toThrow(NotFoundError);
    await expect(decide(token, "approved", undefined, h.anonymous)).rejects.toThrow(UnauthorizedError);
    h.c.ports.clock.advance(31 * DAY);
    await expect(decide(token, "approved")).rejects.toThrow(GoneError);
  });

  it("allows revisions beyond the free ones, flags them and alerts the owner once per proof", async () => {
    const order = await h.order();
    const results = [];
    for (let round = 0; round < 3; round++) {
      const sent = await h.send(order);
      results.push(await decide(await h.tokenOf(sent.proofId), "changes_requested", CHANGES));
    }
    expect(results.map((r) => r.extraRevision)).toEqual([false, false, true]);
    expect(await h.outbox("alert.proof_extra_revision")).toHaveLength(1);
    expect((await h.c.proofs.decisions.currentForOrder(h.customer, order.number))?.revisionsUsed).toBe(3);
  });

  it("allows 20 decisions per IP in 10 minutes, then 429", async () => {
    const rc = testRequestContext(h.customer.actor, { ip: "198.51.100.7" });
    for (let i = 0; i < 20; i++) await expect(decide("A".repeat(43), "approved", undefined, rc)).rejects.toThrow(NotFoundError);
    await expect(decide("A".repeat(43), "approved", undefined, rc)).rejects.toThrow(RateLimitedError);
  });
});

describe("decideForOrder", () => {
  it("decides the order's latest proof from the account area", async () => {
    const { order } = await sentProof();
    await expect(h.c.proofs.decisions.decideForOrder(h.customer, { number: order.number, decision: "approved" })).resolves.toMatchObject({ stage: "production" });
  });

  it("409 when no proof was sent, 404 for someone else's order", async () => {
    const order = await h.order();
    await expect(h.c.proofs.decisions.decideForOrder(h.customer, { number: order.number, decision: "approved" })).rejects.toThrow(ConflictError);
    await expect(h.c.proofs.decisions.decideForOrder(h.other, { number: order.number, decision: "approved" })).rejects.toThrow(NotFoundError);
  });
});
