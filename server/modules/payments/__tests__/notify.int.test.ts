import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { wireServices } from "@/server/container";
import { InternalError } from "@/server/lib/errors";
import type { BulkOutbox, Outbox } from "@/server/lib/outbox/outbox";
import { createTestPorts, testRequestContext } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createPaymentsHarness, signedNotify, type PaymentsHarness } from "./payments-harness";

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

const report = (attempt: { payhereOrderId: string; amountStr: string }, statusCode: string, extra: Partial<Parameters<typeof signedNotify>[0]> = {}) =>
  signedNotify({ orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode, ...extra });

describe("notify: verified success (T1)", () => {
  it("marks the order paid, moves it to new and records the attempt's payment id", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "2", { paymentId: "320025071278" }))).toBe("applied");

    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new", needsReview: false });
    const [row] = await h.attempts(order.id);
    expect(row).toMatchObject({ status: "success", payherePaymentId: "320025071278" });
    const [event] = await h.events();
    expect(event).toMatchObject({ payhereOrderId: attempt.payhereOrderId, payherePaymentId: "320025071278", statusCode: 2, sigValid: true, amountMatch: true, processed: true, source: "notify" });
  });

  it("audits as PayHere and queues payment.succeeded and the retrieval check once", async () => {
    const { order, attempt } = await h.cardOrder();
    await h.notify(report(attempt, "2"));
    const [audit] = await h.audit("payment.succeeded");
    expect(audit).toMatchObject({ actorType: "payhere", actorId: null, entityType: "order", entityId: order.id });
    expect(await h.outbox("payment.succeeded")).toHaveLength(1);
    expect((await h.outbox("payment.succeeded"))[0]?.payload).toEqual({ orderId: order.id, number: order.number, method: "card" });
    expect((await h.outbox("payment.retrieval_check"))[0]?.payload).toEqual({ attemptId: attempt.id });
    expect((await h.orderEvents(order.id)).map((e) => e.type)).toEqual(["payment.succeeded"]);
  });
});

describe("notify: duplicates and forgeries", () => {
  it("processes a repeated notify once (T2)", async () => {
    const { order, attempt } = await h.cardOrder();
    await h.notify(report(attempt, "2"));
    expect(await h.notify(report(attempt, "2"))).toBe("duplicate");
    expect(await h.events()).toHaveLength(1);
    expect(await h.outbox("payment.succeeded")).toHaveLength(1);
    expect(await h.audit("payment.succeeded")).toHaveLength(1);
    expect((await h.orderRow(order.id)).paymentStatus).toBe("paid");
  });

  it("stores a bad signature as invalid and changes nothing (T3)", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "2", { md5sig: "0".repeat(32) }))).toBe("rejected");
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "pending", stage: "awaiting_payment" });
    const [event] = await h.events();
    expect(event).toMatchObject({ sigValid: false, processed: false, payherePaymentId: null });
    // A forgery never occupies the dedupe slot: the real notify still goes through.
    expect(await h.notify(report(attempt, "2"))).toBe("applied");
  });

  it("rejects an unknown merchant id even with a matching signature", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "2", { merchantId: "9999999" }))).toBe("rejected");
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("stores at most 30 rejected notifies a minute per IP", async () => {
    const { attempt } = await h.cardOrder();
    for (let i = 0; i < 31; i++) await h.notify(report(attempt, "2", { md5sig: "F".repeat(32) }));
    expect(await h.events()).toHaveLength(30);
  });

  it("ignores a malformed body without storing anything", async () => {
    await h.cardOrder();
    expect(await h.notify(new URLSearchParams({ merchant_id: "1211149", order_id: "SL1-1" }))).toBe("malformed");
    const repeated = report({ payhereOrderId: "SL1-1", amountStr: "1.00" }, "2");
    repeated.append("status_code", "2");
    expect(await h.notify(repeated)).toBe("malformed");
    expect(await h.events()).toHaveLength(0);
  });
});

describe("notify: amounts and unknown attempts", () => {
  it("flags an amount mismatch for review, alerts the owner and leaves the order unpaid (T4)", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "2", { amount: "1.00" }))).toBe("amount_mismatch");
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "pending", stage: "awaiting_payment", needsReview: true });
    expect((await h.events())[0]).toMatchObject({ sigValid: true, amountMatch: false, processed: false });
    expect((await h.outbox("alert.payment_review"))[0]?.payload).toEqual({ orderId: order.id, number: order.number, reason: "amount_mismatch" });
    expect((await h.attempts(order.id))[0]?.status).toBe("pending");
  });

  it("treats another currency as a mismatch (T5)", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "2", { currency: "USD" }))).toBe("amount_mismatch");
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("stores a verified notify for an attempt we don't know and changes nothing (T6)", async () => {
    expect(await h.notify(report({ payhereOrderId: "SL9999-1", amountStr: "100.00" }, "2"))).toBe("unknown_order");
    expect((await h.events())[0]).toMatchObject({ payhereOrderId: "SL9999-1", amountMatch: false, processed: false });
  });
});

describe("notify: other statuses", () => {
  it("records a failed payment and queues the retry email (T7)", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "-2"))).toBe("applied");
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "failed", stage: "awaiting_payment" });
    expect((await h.attempts(order.id))[0]?.status).toBe("failed");
    expect(await h.outbox("payment.failed")).toHaveLength(1);
  });

  it("records a cancelled payment (T8)", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "-1"))).toBe("applied");
    expect((await h.orderRow(order.id)).paymentStatus).toBe("cancelled");
  });

  it("stores a pending notify without changing the order (T9)", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "0"))).toBe("no_change");
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
    expect((await h.events())[0]).toMatchObject({ statusCode: 0, processed: true });
  });

  it("stores an unknown status code and changes nothing", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "5"))).toBe("unknown_status");
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("keeps a paid order paid when a failure arrives after the success (T14)", async () => {
    const { order, attempt } = await h.cardOrder();
    await h.notify(report(attempt, "2"));
    expect(await h.notify(report(attempt, "-2"))).toBe("no_change");
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new" });
    expect((await h.attempts(order.id))[0]?.status).toBe("success");
  });

  it("accepts a success on a retry after the first attempt failed", async () => {
    const { order, attempt } = await h.cardOrder();
    await h.notify(report(attempt, "-2"));
    const second = await h.f.makePaymentAttempt({ order, attemptNo: 2 });
    expect(await h.notify(report(second, "2", { paymentId: "320025071279" }))).toBe("applied");
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new" });
  });

  it("flags a second successful attempt as a possible double payment", async () => {
    const { order, attempt } = await h.cardOrder();
    const second = await h.f.makePaymentAttempt({ order, attemptNo: 2 });
    await h.notify(report(second, "2", { paymentId: "1001" }));
    expect(await h.notify(report(attempt, "2", { paymentId: "1002" }))).toBe("no_change");
    expect((await h.orderRow(order.id)).needsReview).toBe(true);
    expect((await h.outbox("alert.payment_review"))[0]?.payload).toMatchObject({ reason: "duplicate_payment" });
  });

  it("flags a payment that arrives after the order was cancelled", async () => {
    const { order, attempt } = await h.cardOrder({ stage: "cancelled", paymentStatus: "expired" });
    expect(await h.notify(report(attempt, "2"))).toBe("applied");
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "cancelled", needsReview: true });
  });
});

describe("notify: chargebacks", () => {
  it("cancels an order that hasn't shipped and alerts the owner", async () => {
    const { order, attempt } = await h.paidCardOrder();
    expect(await h.notify(report(attempt, "-3"))).toBe("applied");
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "charged_back", stage: "cancelled", cancelledReason: "Payment charged back" });
    expect((await h.attempts(order.id))[0]?.status).toBe("charged_back");
    expect((await h.outbox("alert.payment_review"))[0]?.payload).toMatchObject({ reason: "chargeback" });
  });

  it("keeps a shipped order shipped but still alerts", async () => {
    const { order, attempt } = await h.paidCardOrder();
    await h.db.update((await import("@/server/db/schema")).orders).set({ stage: "shipped" });
    await h.notify(report(attempt, "-3"));
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "charged_back", stage: "shipped" });
    expect((await h.audit("payment.chargeback_handled"))[0]?.details).toMatchObject({ orderCancelled: false });
  });

  it("ignores a chargeback for an order that was never paid", async () => {
    const { order, attempt } = await h.cardOrder();
    expect(await h.notify(report(attempt, "-3"))).toBe("no_change");
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });
});

describe("notify: stored payload", () => {
  it("keeps the card's last 4 digits only: no card holder name, expiry, full number or signature", async () => {
    const { attempt } = await h.cardOrder();
    await h.notify(report(attempt, "2", { extra: { card_holder_name: "NIMALI PERERA", card_no: "************4564", card_expiry: "0128", custom_1: "x" } }));
    const [event] = await h.events();
    expect(event?.payloadRedacted).toMatchObject({ card_last4: "4564", method: "VISA", status_code: "2", payhere_amount: attempt.amountStr });
    const json = JSON.stringify(event?.payloadRedacted);
    for (const secret of ["NIMALI", "0128", "************4564", "md5sig", "custom_1"]) expect(json).not.toContain(secret);
  });
});

describe("notify: minimal bodies", () => {
  it("stores only the fields PayHere sent", async () => {
    const { attempt } = await h.cardOrder();
    const form = report(attempt, "2");
    form.delete("method");
    form.delete("status_message");
    expect(await h.notify(form)).toBe("applied");
    expect(Object.keys((await h.events())[0]?.payloadRedacted ?? {}).sort()).toEqual(["merchant_id", "order_id", "payhere_amount", "payhere_currency", "payment_id", "status_code"]);
  });

  it("rate-limits rejected notifies even without a client IP", async () => {
    const { attempt } = await h.cardOrder();
    const noIp = testRequestContext({ type: "payhere" }, { ip: undefined });
    expect(await h.c.payments.notify.handle(noIp, report(attempt, "2", { md5sig: "A".repeat(32) }))).toBe("rejected");
    expect((await h.events())[0]?.sigValid).toBe(false);
  });
});

describe("notify: infrastructure failure", () => {
  it("throws (the route answers 500) and writes nothing, so PayHere's retry starts clean", async () => {
    const { order, attempt } = await h.cardOrder();
    const fail = async () => { throw new InternalError("outbox down"); };
    const failingOutbox: Outbox & BulkOutbox = { enqueue: fail, enqueueMany: fail };
    const services = wireServices({ ...createTestPorts(testDb.db), outbox: failingOutbox });
    await expect(services.payments.notify.handle(testRequestContext({ type: "payhere" }), report(attempt, "2"))).rejects.toThrow("outbox down");
    expect(await h.events()).toHaveLength(0);
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "pending", stage: "awaiting_payment" });
    expect((await h.attempts(order.id))[0]?.status).toBe("pending");
    expect(await h.audit("payment.succeeded")).toHaveLength(0);
    expect(await h.notify(report(attempt, "2"))).toBe("applied");
  });
});
