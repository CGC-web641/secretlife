import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { paymentMethodEnum } from "@/server/db/schema";
import { ForbiddenError } from "@/server/lib/errors";
import { HOUR_MS, MINUTE_MS } from "@/server/lib/time";
import { createPaymentsHarness, signedNotify, type PaymentsHarness } from "@/server/modules/payments/__tests__/payments-harness";
import { testRequestContext } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 12: the expire-orders job (payments module's PaymentExpiryService through the runner).

let testDb: TestDb;
let h: PaymentsHarness;
const system = testRequestContext({ type: "system", job: "expire-orders" });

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
const later = (ms: number): Date => new Date(h.c.ports.clock.now().getTime() + ms);
const run = () => h.c.jobs.runner.runJob("expire-orders");

describe("expire-orders", () => {
  it("expires a pending card order past its 24 hours, with its pending attempt, and sends no email", async () => {
    const { order, attempt } = await h.cardOrder({ expiresAt: ago(MINUTE_MS) });
    expect(await run()).toMatchObject({ status: "succeeded", stats: { expired: 1, card: 1, bank: 0, partial: false } });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "expired", stage: "awaiting_payment" });
    expect((await h.attempts(order.id))[0]).toMatchObject({ id: attempt.id, status: "expired" });
    expect((await h.orderEvents(order.id)).at(-1)).toMatchObject({ type: "payment.expired", actorType: "system", data: { method: "card", attemptsExpired: 1 } });
    expect((await h.audit("payment.expired"))[0]).toMatchObject({ actorType: "system", actorId: "expire-orders", entityId: order.id });
    expect(await h.outbox("order.expired")).toHaveLength(0);
  });

  it("leaves orders that are paid, or not yet due, alone", async () => {
    const paid = await h.order({ expiresAt: ago(HOUR_MS), paymentStatus: "paid", stage: "new" });
    const notYet = await h.order({ expiresAt: later(MINUTE_MS) });
    const noExpiry = await h.order({ expiresAt: null });
    expect(await run()).toMatchObject({ stats: { expired: 0 } });
    expect((await h.orderRow(paid.id)).paymentStatus).toBe("paid");
    expect((await h.orderRow(notYet.id)).paymentStatus).toBe("pending");
    expect((await h.orderRow(noExpiry.id)).paymentStatus).toBe("pending");
  });

  it("expires a bank order after 72 hours and queues the customer's email, which the outbox sends", async () => {
    const order = await h.order({ method: "bank", expiresAt: ago(MINUTE_MS) });
    expect(await run()).toMatchObject({ stats: { expired: 1, bank: 1 } });
    expect((await h.orderRow(order.id)).paymentStatus).toBe("expired");
    expect((await h.outbox("order.expired"))[0]?.payload).toEqual({ orderId: order.id, number: order.number });
    await h.c.jobs.runner.runJob("outbox");
    expect(h.c.ports.email.sent.map((m) => m.subject)).toContain(`Order #${order.number} was not paid in time`);
  });

  it("keeps a bank order open while its submitted slip waits for staff", async () => {
    const order = await h.order({ method: "bank", expiresAt: later(HOUR_MS) });
    const uploadId = (await h.f.makeUpload({ purpose: "slip", ownerType: "order", ownerRef: order.id, mime: "application/pdf", width: null, height: null })).id;
    await h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: order.number, uploadId });
    h.c.ports.clock.advance(2 * HOUR_MS);
    expect(await run()).toMatchObject({ stats: { expired: 0 } });
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("is idempotent: a second run changes nothing and queues nothing more", async () => {
    const order = await h.order({ method: "bank", expiresAt: ago(MINUTE_MS) });
    await run();
    expect(await run()).toMatchObject({ stats: { expired: 0 } });
    expect((await h.orderEvents(order.id)).filter((e) => e.type === "payment.expired")).toHaveLength(1);
    expect(await h.outbox("order.expired")).toHaveLength(1);
  });

  it("works through more than one batch", async () => {
    for (let i = 0; i < 3; i++) await h.order({ expiresAt: ago(MINUTE_MS) });
    const result = await h.c.payments.expiry.expireDue(system, { limit: 2 });
    expect(result).toMatchObject({ expired: 2, more: true });
    expect(await h.c.payments.expiry.expireDue(system, { limit: 2 })).toMatchObject({ expired: 1, more: false });
  });

  it("still lets a late PayHere success pay an expired card order", async () => {
    const { order, attempt } = await h.cardOrder({ expiresAt: ago(MINUTE_MS) });
    await run();
    await h.notify(signedNotify({ orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode: "2" }));
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new" });
  });

  it("has nothing to do for cash on delivery, which no longer exists (ADR 0015)", async () => {
    expect(paymentMethodEnum.enumValues).toEqual(["card", "bank"]);
    await expect(h.order({ method: "cod" as never })).rejects.toThrow();
  });

  it("refuses anyone but the system", async () => {
    await expect(h.c.payments.expiry.expireDue(h.owner, { limit: 10 })).rejects.toThrow(ForbiddenError);
  });
});
