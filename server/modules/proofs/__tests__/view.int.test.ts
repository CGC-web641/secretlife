import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GoneError, NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createProofsHarness, type ProofsHarness } from "./proofs-harness";

let testDb: TestDb;
let h: ProofsHarness;
const DAY = 24 * 60 * 60_000;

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

const notFound = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(NotFoundError);
  return { name: (error as Error).name, message: (error as Error).message };
};

describe("viewByToken", () => {
  it("gives the owner the proof with a signed preview link, never the original file's key", async () => {
    const order = await h.order();
    const sent = await h.send(order);
    const view = await h.c.proofs.decisions.viewByToken(h.customer, await h.tokenOf(sent.proofId));
    expect(view).toMatchObject({
      orderNumber: order.number, version: 1, message: "Hi Nethmi! Here's your proof 💕\nReply with any changes.", decision: "pending",
      canDecide: true, isLatest: true, revisionsUsed: 0, freeRevisions: 2, items: [expect.objectContaining({ qty: expect.any(Number) })],
    });
    const [proof] = await h.proofRows(order.id);
    const preview = await h.upload(proof?.previewUploadId ?? "");
    const original = await h.upload(proof?.uploadId ?? "");
    expect(view.previewUrl).toContain(preview.key);
    expect(JSON.stringify(view)).not.toContain(original.key);
  });

  it("answers unknown, malformed and other customers' links with the same 404", async () => {
    const order = await h.order();
    const token = await h.tokenOf((await h.send(order)).proofId);
    const shapes = await Promise.all([
      notFound(h.c.proofs.decisions.viewByToken(h.customer, "A".repeat(43))),
      notFound(h.c.proofs.decisions.viewByToken(h.customer, "not-a-token")),
      notFound(h.c.proofs.decisions.viewByToken(h.other, token)),
    ]);
    expect(new Set(shapes.map((s) => JSON.stringify(s))).size).toBe(1);
  });

  it("needs a customer session", async () => {
    const order = await h.order();
    const token = await h.tokenOf((await h.send(order)).proofId);
    await expect(h.c.proofs.decisions.viewByToken(h.anonymous, token)).rejects.toThrow(UnauthorizedError);
    await expect(h.c.proofs.decisions.viewByToken(h.designer, token)).rejects.toThrow(UnauthorizedError);
  });

  it("tells the owner an undecided link expired after 30 days; others still get 404", async () => {
    const order = await h.order();
    const token = await h.tokenOf((await h.send(order)).proofId);
    h.c.ports.clock.advance(30 * DAY);
    await expect(h.c.proofs.decisions.viewByToken(h.customer, token)).rejects.toThrow(GoneError);
    await notFound(h.c.proofs.decisions.viewByToken(h.other, token));
  });

  it("shows an older version read-only", async () => {
    const order = await h.order();
    const first = await h.send(order);
    const firstToken = await h.tokenOf(first.proofId);
    await h.c.orders.workflow.recordChangesRequested(h.designer, { orderId: order.id, note: "Customer wants a warmer tone." });
    await h.send(order);
    expect(await h.c.proofs.decisions.viewByToken(h.customer, firstToken)).toMatchObject({ isLatest: false, canDecide: false });
  });

  it("can't be decided once the order left proof_sent", async () => {
    const order = await h.order();
    const token = await h.tokenOf((await h.send(order)).proofId);
    await h.c.orders.workflow.cancel(h.owner, { orderId: order.id, reason: "Customer cancelled" });
    expect(await h.c.proofs.decisions.viewByToken(h.customer, token)).toMatchObject({ isLatest: true, canDecide: false });
  });
});

describe("currentForOrder", () => {
  it("returns the latest proof for the customer's own order, null before one is sent, 404 for others", async () => {
    const order = await h.order();
    expect(await h.c.proofs.decisions.currentForOrder(h.customer, order.number)).toBeNull();
    await h.send(order);
    expect(await h.c.proofs.decisions.currentForOrder(h.customer, order.number)).toMatchObject({ version: 1, canDecide: true });
    await expect(h.c.proofs.decisions.currentForOrder(h.other, order.number)).rejects.toThrow(NotFoundError);
  });
});
