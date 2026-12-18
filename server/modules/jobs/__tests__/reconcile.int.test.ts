import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orders } from "@/server/db/schema";
import { ForbiddenError } from "@/server/lib/errors";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@/server/lib/time";
import { createPaymentsHarness, type PaymentsHarness } from "@/server/modules/payments/__tests__/payments-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 12: reconcile-payments (missed notifies, T20; retrieval double-checks of notified successes).

let testDb: TestDb;
let h: PaymentsHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createPaymentsHarness(testDb.db);
});

const ago = (ms: number): Date => new Date(h.c.ports.clock.now().getTime() - ms);
const run = () => h.c.jobs.runner.runJob("reconcile-payments");
type Status = "success" | "failed" | "cancelled" | "pending" | "chargedback" | "refunded";
const payhereHas = (attempt: { payhereOrderId: string; amountCents: number }, status: Status = "success", amountCents = attempt.amountCents) =>
  h.c.ports.payhere.addPayment({ paymentId: `pay-${attempt.payhereOrderId}`, orderId: attempt.payhereOrderId, status, amountCents, currency: "LKR" });
async function staleAttempt(age = HOUR_MS) {
  const order = await h.order();
  return { order, attempt: await h.f.makePaymentAttempt({ order, createdAt: ago(age) }) };
}

describe("pending attempts (missed notifies)", () => {
  it("applies a success PayHere recorded but never told us about, through the notify path (T20)", async () => {
    const { order, attempt } = await staleAttempt();
    payhereHas(attempt);
    expect(await run()).toMatchObject({ status: "succeeded", stats: { checked: 1, applied: 1, errors: 0, partial: false } });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new" });
    expect((await h.events())[0]).toMatchObject({ source: "reconcile", processed: true });
    expect((await h.audit("payment.succeeded"))[0]).toMatchObject({ actorType: "system", actorId: "reconcile-payments" });
    expect(await h.outbox("payment.succeeded")).toHaveLength(1);
  });

  it.each([["failed", "failed"], ["cancelled", "cancelled"]] as const)("marks the payment %s when PayHere says so", async (payhere, expected) => {
    const { order, attempt } = await staleAttempt();
    payhereHas(attempt, payhere);
    expect(await run()).toMatchObject({ stats: { applied: 1 } });
    expect((await h.orderRow(order.id)).paymentStatus).toBe(expected);
    expect((await h.attempts(order.id))[0]?.status).toBe(expected);
  });

  it("changes nothing when PayHere can't be reached, and counts it", async () => {
    const { order } = await staleAttempt();
    h.c.ports.payhere.failNext("retrieve");
    expect(await run()).toMatchObject({ status: "succeeded", stats: { checked: 1, errors: 1, applied: 0 } });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "pending", needsReview: false });
  });

  it("counts an attempt PayHere has no record of, and leaves it pending", async () => {
    const { order } = await staleAttempt();
    expect(await run()).toMatchObject({ stats: { checked: 1, notFound: 1 } });
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("skips orders that are already paid (another attempt), without asking PayHere", async () => {
    const { order } = await staleAttempt();
    await testDb.db.update(orders).set({ paymentStatus: "paid", stage: "new" });
    expect(await run()).toMatchObject({ stats: { checked: 0, skipped: 1 } });
    expect(h.c.ports.payhere.lookups).toEqual([]);
    expect((await h.orderRow(order.id)).paymentStatus).toBe("paid");
  });

  it("leaves attempts younger than 30 minutes or older than 7 days to others", async () => {
    await staleAttempt(10 * MINUTE_MS);
    await staleAttempt(8 * DAY_MS);
    expect(await run()).toMatchObject({ stats: { checked: 0 } });
    expect(h.c.ports.payhere.lookups).toEqual([]);
  });

  it("walks every pending attempt in batches without repeating one", async () => {
    for (let i = 0; i < 30; i++) await staleAttempt(HOUR_MS + i * MINUTE_MS);
    expect(await run()).toMatchObject({ stats: { checked: 30, notFound: 30 } });
    expect(new Set(h.c.ports.payhere.lookups).size).toBe(30);
  });

  it("refuses anyone but the system", async () => {
    await expect(h.c.payments.reconciliation.reconcilePending(h.owner, { limit: 5, after: null })).rejects.toThrow(ForbiddenError);
  });
});

describe("retrieval checks of notified successes", () => {
  it("confirms a matching success and marks the check done", async () => {
    const { order, attempt } = await h.paidCardOrder();
    payhereHas(attempt);
    expect(await run()).toMatchObject({ stats: { checksDone: 1 } });
    expect((await h.outbox("payment.retrieval_check"))[0]).toMatchObject({ status: "sent" });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", needsReview: false });
  });

  it("flags a mismatch for review and alerts the owner", async () => {
    const { order, attempt } = await h.paidCardOrder();
    payhereHas(attempt, "success", 100);
    await run();
    expect((await h.orderRow(order.id)).needsReview).toBe(true);
    expect((await h.outbox("alert.payment_review"))[0]?.payload).toMatchObject({ reason: "retrieval_mismatch" });
  });

  it("retries the check later when PayHere is down", async () => {
    const { order } = await h.paidCardOrder();
    h.c.ports.payhere.failNext("retrieve");
    expect(await run()).toMatchObject({ stats: { checksRetrying: 1 } });
    expect((await h.outbox("payment.retrieval_check"))[0]).toMatchObject({ status: "pending", attempts: 1 });
    expect((await h.orderRow(order.id)).needsReview).toBe(false);
  });
});
