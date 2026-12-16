import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError, PaymentError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { eq } from "drizzle-orm";
import type { PayHereClient } from "@/server/adapters/payhere/types";
import { wireServices } from "@/server/container";
import { orders } from "@/server/db/schema";
import { createTestPorts } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createPaymentsHarness, type PaymentsHarness } from "./payments-harness";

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

const refund = (orderNumber: string, amountCents: number, rc = h.owner) =>
  h.c.payments.refunds.refund(rc, { orderNumber, amountCents, reason: "Frame arrived damaged" });

describe("refund", () => {
  it("refunds part, then the rest: partially_refunded, then refunded", async () => {
    const { order } = await h.paidCardOrder();
    expect(await refund(order.number, 100_000)).toEqual({ orderNumber: order.number, paymentStatus: "partially_refunded", stage: "new", refundedCents: 100_000 });
    expect((await h.orderRow(order.id)).paymentStatus).toBe("partially_refunded");
    expect(await refund(order.number, 489_000)).toMatchObject({ paymentStatus: "refunded", refundedCents: 589_000 });
    expect((await h.orderRow(order.id)).paymentStatus).toBe("refunded");

    expect((await h.refunds(order.id)).map((r) => [r.amountCents, r.status])).toEqual([[100_000, "succeeded"], [489_000, "succeeded"]]);
    expect(h.c.ports.payhere.refunds).toEqual([
      { paymentId: "320025071278", amount: "1000.00", description: "Frame arrived damaged" },
      { paymentId: "320025071278", amount: "4890.00", description: "Frame arrived damaged" },
    ]);
    expect(await h.outbox("payment.refunded")).toHaveLength(2);
  });

  it("refunds the whole payment in one go without an amount (PayHere's full refund)", async () => {
    const { order } = await h.paidCardOrder();
    await refund(order.number, 589_000);
    expect(h.c.ports.payhere.refunds[0]?.amount).toBeNull();
    expect((await h.refunds(order.id))[0]).toMatchObject({ status: "succeeded", payhereRef: "fake-refund-1" });
  });

  it("answers 409 to more than is left, without calling PayHere", async () => {
    const { order } = await h.paidCardOrder();
    await refund(order.number, 500_000);
    await expect(refund(order.number, 89_001)).rejects.toThrow(ConflictError);
    expect(h.c.ports.payhere.refunds).toHaveLength(1);
    expect(await h.refunds(order.id)).toHaveLength(1);
  });

  it("refuses a designer with 403", async () => {
    const { order } = await h.paidCardOrder();
    await expect(refund(order.number, 1_000, h.designer)).rejects.toThrow(ForbiddenError);
    expect(await h.refunds(order.id)).toHaveLength(0);
  });

  it("marks the refund failed and keeps the payment status when PayHere declines", async () => {
    const { order } = await h.paidCardOrder();
    h.c.ports.payhere.failNext("refund", "declined");
    await expect(refund(order.number, 100_000)).rejects.toThrow(PaymentError);
    expect((await h.orderRow(order.id)).paymentStatus).toBe("paid");
    expect((await h.refunds(order.id))[0]).toMatchObject({ status: "failed", payhereRef: null });
    expect(await h.audit("refund.failed")).toHaveLength(1);
    // A failed refund doesn't use up the amount: the owner can try again.
    expect(await refund(order.number, 589_000)).toMatchObject({ paymentStatus: "refunded" });
  });

  it("treats PayHere being unreachable the same way", async () => {
    const { order } = await h.paidCardOrder();
    h.c.ports.payhere.failNext("refund", "unavailable");
    await expect(refund(order.number, 100_000)).rejects.toThrow(PaymentError);
    expect((await h.refunds(order.id))[0]?.status).toBe("failed");
  });

  it("writes audit rows for the request and the outcome, as the owner", async () => {
    const { order } = await h.paidCardOrder();
    await refund(order.number, 100_000);
    const [requested] = await h.audit("refund.requested");
    const [succeeded] = await h.audit("refund.succeeded");
    expect(requested).toMatchObject({ actorType: "admin", entityId: order.id, details: { amountCents: 100_000 } });
    expect(succeeded).toMatchObject({ actorType: "admin", entityId: order.id });
    expect(JSON.stringify([requested?.details, succeeded?.details])).not.toContain("damaged");
  });

  it("refuses an unpaid order, a bank-transfer order, an unknown number and a customer", async () => {
    const { order: unpaid } = await h.cardOrder();
    await expect(refund(unpaid.number, 1_000)).rejects.toThrow(ConflictError);
    const bank = await h.order({ method: "bank", paymentStatus: "paid", stage: "shipped" });
    await expect(refund(bank.number, 1_000)).rejects.toThrow(ValidationError);
    await expect(refund("SL1", 1_000)).rejects.toThrow(NotFoundError);
    await expect(refund(unpaid.number, 1_000, h.customer)).rejects.toThrow(UnauthorizedError);
  });

  it("answers 409 for a paid order with no card payment on record", async () => {
    const order = await h.order({ paymentStatus: "paid", stage: "new" });
    await expect(refund(order.number, 1_000)).rejects.toThrow(ConflictError);
  });

  it("marks the refund failed whatever goes wrong calling PayHere", async () => {
    const { order } = await h.paidCardOrder();
    const broken: PayHereClient = { retrievePayments: async () => [], refund: async () => { throw new TypeError("socket hang up"); } };
    const services = wireServices({ ...createTestPorts(testDb.db), payhere: broken });
    await expect(services.payments.refunds.refund(h.owner, { orderNumber: order.number, amountCents: 1_000, reason: "Damaged" })).rejects.toThrow(PaymentError);
    expect((await h.refunds(order.id))[0]?.status).toBe("failed");
  });

  it("still records a refund PayHere made after a chargeback changed the order, and flags it", async () => {
    const { order } = await h.paidCardOrder();
    const racing: PayHereClient = {
      retrievePayments: async () => [],
      refund: async () => {
        await testDb.db.update(orders).set({ paymentStatus: "charged_back" }).where(eq(orders.id, order.id));
        return { reference: "r-1" };
      },
    };
    const services = wireServices({ ...createTestPorts(testDb.db), payhere: racing });
    expect(await services.payments.refunds.refund(h.owner, { orderNumber: order.number, amountCents: 1_000, reason: "Damaged" })).toMatchObject({ paymentStatus: "paid" });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "charged_back", needsReview: true });
    expect((await h.refunds(order.id))[0]).toMatchObject({ status: "succeeded", payhereRef: "r-1" });
  });

  it("validates the amount and the reason", async () => {
    const { order } = await h.paidCardOrder();
    await expect(h.c.payments.refunds.refund(h.owner, { orderNumber: order.number, amountCents: 0, reason: "x" })).rejects.toThrow(ValidationError);
    await expect(h.c.payments.refunds.refund(h.owner, { orderNumber: order.number, amountCents: 10.5, reason: "Damaged" })).rejects.toThrow(ValidationError);
  });
});
