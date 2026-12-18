import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { InternalError, NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import { testRequestContext } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createPaymentsHarness, type PaymentsHarness } from "./payments-harness";

let testDb: TestDb;
let h: PaymentsHarness;
const job = testRequestContext({ type: "system", job: "payments.retrieval_check" });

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

const payhereHas = (attempt: { payhereOrderId: string; amountCents: number }, overrides: Partial<{ status: "success" | "chargedback" | "refunded" | "pending"; amountCents: number; paymentId: string }> = {}) =>
  h.c.ports.payhere.addPayment({ paymentId: "320025071278", orderId: attempt.payhereOrderId, status: "success", amountCents: attempt.amountCents, currency: "LKR", ...overrides });

describe("confirmWithRetrieval: a recorded success", () => {
  it("changes nothing when PayHere's record matches", async () => {
    const { order, attempt } = await h.paidCardOrder();
    payhereHas(attempt);
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "match" });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", needsReview: false });
    expect(await h.outbox("alert.payment_review")).toHaveLength(0);
    expect(h.c.ports.payhere.lookups).toEqual([attempt.payhereOrderId]);
  });

  it("treats a refund at PayHere as matching", async () => {
    const { attempt } = await h.paidCardOrder();
    payhereHas(attempt, { status: "refunded" });
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "match" });
  });

  it("flags an amount mismatch for review and alerts the owner, without touching the payment", async () => {
    const { order, attempt } = await h.paidCardOrder();
    payhereHas(attempt, { amountCents: 100 });
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "mismatch" });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", needsReview: true });
    expect((await h.outbox("alert.payment_review"))[0]?.payload).toMatchObject({ reason: "retrieval_mismatch" });
    expect((await h.audit("payment.needs_review"))[0]).toMatchObject({ actorType: "system", actorId: "payments.retrieval_check" });
  });

  it("flags a success PayHere has no record of", async () => {
    const { order, attempt } = await h.paidCardOrder();
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "mismatch" });
    expect((await h.orderRow(order.id)).needsReview).toBe(true);
  });

  it("changes nothing when PayHere can't be reached (the job tries again later)", async () => {
    const { order, attempt } = await h.paidCardOrder();
    h.c.ports.payhere.failNext("retrieve");
    await expect(h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).rejects.toThrow(InternalError);
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", needsReview: false });
    expect(await h.audit("payment.needs_review")).toHaveLength(0);
  });
});

describe("confirmWithRetrieval: reconciliation", () => {
  it("applies a success we never heard about through the notify path, as source reconcile", async () => {
    const { order, attempt } = await h.cardOrder();
    payhereHas(attempt);
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "applied" });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new" });
    expect((await h.events())[0]).toMatchObject({ source: "reconcile", sigValid: true, amountMatch: true });
    expect(await h.outbox("payment.succeeded")).toHaveLength(1);
    expect(await h.outbox("payment.retrieval_check")).toHaveLength(0);
  });

  it("does not apply a success whose amount differs; it flags it instead", async () => {
    const { order, attempt } = await h.cardOrder();
    payhereHas(attempt, { amountCents: 100 });
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "mismatch" });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "pending", needsReview: true });
  });

  it("applies a chargeback we missed", async () => {
    const { order, attempt } = await h.paidCardOrder();
    payhereHas(attempt, { status: "chargedback" });
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "applied" });
    expect((await h.orderRow(order.id)).paymentStatus).toBe("charged_back");
  });

  it("reports not_found for an open attempt PayHere doesn't know, and match for one still pending there", async () => {
    const { attempt } = await h.cardOrder();
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "not_found" });
    payhereHas(attempt, { status: "pending" });
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "match" });
  });

  it("changes nothing for a chargeback on an attempt that was never paid", async () => {
    const { order, attempt } = await h.cardOrder();
    payhereHas(attempt, { status: "chargedback" });
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "match" });
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("is idempotent: a second run after applying changes nothing", async () => {
    const { attempt } = await h.cardOrder();
    payhereHas(attempt);
    await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id);
    expect(await h.c.payments.retrieval.confirmWithRetrieval(job, attempt.id)).toEqual({ outcome: "match" });
    expect(await h.outbox("payment.succeeded")).toHaveLength(1);
  });
});

describe("recheckOrder (staff)", () => {
  it("lets designers and owners re-check the latest attempt by order number", async () => {
    const { order, attempt } = await h.paidCardOrder();
    payhereHas(attempt);
    expect(await h.c.payments.retrieval.recheckOrder(h.designer, { orderNumber: order.number })).toEqual({ outcome: "match" });
    expect(await h.c.payments.retrieval.recheckOrder(h.owner, { orderNumber: order.number })).toEqual({ outcome: "match" });
  });

  it("refuses customers and visitors, and 404s an unknown order or attempt", async () => {
    const { order, attempt } = await h.paidCardOrder();
    await expect(h.c.payments.retrieval.recheckOrder(h.customer, { orderNumber: order.number })).rejects.toThrow(UnauthorizedError);
    await expect(h.c.payments.retrieval.confirmWithRetrieval(h.anonymous, attempt.id)).rejects.toThrow(UnauthorizedError);
    await expect(h.c.payments.retrieval.recheckOrder(h.owner, { orderNumber: "SL1" })).rejects.toThrow(NotFoundError);
    await expect(h.c.payments.retrieval.confirmWithRetrieval(job, "00000000-0000-4000-8000-000000000000")).rejects.toThrow(NotFoundError);
  });
});
