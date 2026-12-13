import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orders } from "@/server/db/schema";
import type { CustomerId } from "@/server/domain/ids";
import { ConflictError, ForbiddenError, NotFoundError, RateLimitedError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { testRequestContext } from "@/tests/setup/test-container";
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

const codOrder = () => h.order({ method: "cod" });
const bankOrder = (overrides: Parameters<PaymentsHarness["order"]>[0] = {}) => h.order({ method: "bank", ...overrides });
const slip = async (orderId: string, overrides: Parameters<PaymentsHarness["f"]["makeUpload"]>[0] = {}) =>
  (await h.f.makeUpload({ purpose: "slip", ownerType: "order", ownerRef: orderId, mime: "application/pdf", width: null, height: null, ...overrides })).id;
const ship = (id: string) => testDb.db.update(orders).set({ stage: "shipped" }).where(eq(orders.id, id));

describe("confirmCod", () => {
  it("lets a designer confirm a COD order: stage new, confirmed by them, payment still pending", async () => {
    const order = await codOrder();
    expect(await h.c.payments.offline.confirmCod(h.designer, { orderNumber: order.number })).toEqual({ orderNumber: order.number, paymentStatus: "pending", stage: "new" });
    const row = await h.orderRow(order.id);
    expect(row).toMatchObject({ stage: "new", paymentStatus: "pending", codConfirmedBy: h.designer.actor.type === "admin" ? h.designer.actor.id : "" });
    expect(row.codConfirmedAt).toEqual(h.c.ports.clock.now());
    expect((await h.audit("payment.cod_confirmed"))[0]).toMatchObject({ actorType: "admin", entityId: order.id });
    expect(await h.outbox("order.confirmed")).toHaveLength(1);
  });

  it("refuses a second confirmation, a non-COD order and an unknown number", async () => {
    const order = await codOrder();
    await h.c.payments.offline.confirmCod(h.owner, { orderNumber: order.number });
    await expect(h.c.payments.offline.confirmCod(h.owner, { orderNumber: order.number })).rejects.toThrow(ConflictError);
    const { order: card } = await h.cardOrder();
    await expect(h.c.payments.offline.confirmCod(h.owner, { orderNumber: card.number })).rejects.toThrow(ValidationError);
    await expect(h.c.payments.offline.confirmCod(h.owner, { orderNumber: "SL1" })).rejects.toThrow(NotFoundError);
  });

  it("is staff only", async () => {
    const order = await codOrder();
    await expect(h.c.payments.offline.confirmCod(h.customer, { orderNumber: order.number })).rejects.toThrow(UnauthorizedError);
    await expect(h.c.payments.offline.confirmCod(h.anonymous, { orderNumber: order.number })).rejects.toThrow(UnauthorizedError);
  });
});

describe("markCodCollected", () => {
  it("requires the owner (a designer gets 403, audited)", async () => {
    const order = await codOrder();
    await ship(order.id);
    await expect(h.c.payments.offline.markCodCollected(h.designer, { orderNumber: order.number })).rejects.toThrow(ForbiddenError);
    expect(await h.audit("authz.denied")).toHaveLength(1);
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("marks a shipped COD order paid", async () => {
    const order = await codOrder();
    await ship(order.id);
    expect(await h.c.payments.offline.markCodCollected(h.owner, { orderNumber: order.number })).toEqual({ orderNumber: order.number, paymentStatus: "paid", stage: "shipped" });
    expect((await h.orderRow(order.id)).paymentStatus).toBe("paid");
    expect((await h.outbox("payment.succeeded"))[0]?.payload).toMatchObject({ method: "cod" });
  });

  it("refuses an order that hasn't shipped, or was already collected", async () => {
    const order = await codOrder();
    await expect(h.c.payments.offline.markCodCollected(h.owner, { orderNumber: order.number })).rejects.toThrow(ConflictError);
    await ship(order.id);
    await h.c.payments.offline.markCodCollected(h.owner, { orderNumber: order.number });
    await expect(h.c.payments.offline.markCodCollected(h.owner, { orderNumber: order.number })).rejects.toThrow(ConflictError);
  });
});

describe("submitBankSlip", () => {
  it("records the customer's verified slip and alerts staff", async () => {
    const order = await bankOrder();
    const uploadId = await slip(order.id);
    expect(await h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: order.number, uploadId })).toMatchObject({ paymentStatus: "pending" });
    expect((await h.orderEvents(order.id)).at(-1)).toMatchObject({ type: "payment.slip_submitted", actorType: "customer", data: { uploadId } });
    expect((await h.outbox("payment.slip_submitted"))[0]?.payload).toEqual({ orderId: order.id, number: order.number, uploadId });
  });

  it("refuses an unverified upload, another order's slip and a photo", async () => {
    const order = await bankOrder();
    const other = await bankOrder();
    for (const uploadId of [await slip(order.id, { status: "pending", verifiedAt: null }), await slip(other.id), await slip(order.id, { purpose: "photo" })]) {
      await expect(h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: order.number, uploadId })).rejects.toThrow(ValidationError);
    }
    expect(await h.outbox("payment.slip_submitted")).toHaveLength(0);
  });

  it("404s someone else's order and a non-bank order; 409s a paid one; 401 when signed out", async () => {
    const order = await bankOrder();
    const uploadId = await slip(order.id);
    const strangerRc = testRequestContext({ type: "customer", id: (await h.f.makeCustomer()).id as CustomerId, verified: true });
    await expect(h.c.payments.offline.submitBankSlip(strangerRc, { orderNumber: order.number, uploadId })).rejects.toThrow(NotFoundError);
    const { order: card } = await h.cardOrder();
    await expect(h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: card.number, uploadId })).rejects.toThrow(NotFoundError);
    const paid = await bankOrder({ paymentStatus: "paid", stage: "new" });
    await expect(h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: paid.number, uploadId: await slip(paid.id) })).rejects.toThrow(ConflictError);
    await expect(h.c.payments.offline.submitBankSlip(h.anonymous, { orderNumber: order.number, uploadId })).rejects.toThrow(UnauthorizedError);
  });

  it("allows 10 slip submissions an hour per order", async () => {
    const order = await bankOrder();
    const uploadId = await slip(order.id);
    for (let i = 0; i < 10; i++) await h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: order.number, uploadId });
    await expect(h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: order.number, uploadId })).rejects.toThrow(RateLimitedError);
  });
});

describe("verifyBankPayment", () => {
  const submitted = async (overrides: Parameters<PaymentsHarness["order"]>[0] = {}) => {
    const order = await bankOrder(overrides);
    const uploadId = await slip(order.id);
    await h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: order.number, uploadId });
    return { order, uploadId };
  };

  it("owner: marks the order paid, moves it to new and records the verification", async () => {
    const { order, uploadId } = await submitted();
    expect(await h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: "SMP-2026-0042" })).toEqual({ orderNumber: order.number, paymentStatus: "paid", stage: "new" });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new" });
    const [verification] = await h.bankVerifications(order.id);
    expect(verification).toMatchObject({ slipUploadId: uploadId, bankRef: "SMP-2026-0042", verifiedBy: h.owner.actor.type === "admin" ? h.owner.actor.id : "" });
    expect((await h.outbox("payment.succeeded"))[0]?.payload).toMatchObject({ method: "bank" });
    expect(await h.audit("payment.bank_verified")).toHaveLength(1);
  });

  it("refuses a designer with 403", async () => {
    const { order } = await submitted();
    await expect(h.c.payments.offline.verifyBankPayment(h.designer, { orderNumber: order.number, bankRef: "SMP-1" })).rejects.toThrow(ForbiddenError);
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("answers 409 to a second verification and leaves one row", async () => {
    const { order } = await submitted();
    await h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: "SMP-1" });
    await expect(h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: "SMP-2" })).rejects.toThrow(ConflictError);
    expect(await h.bankVerifications(order.id)).toHaveLength(1);
  });

  it("needs a submitted slip", async () => {
    const order = await bankOrder();
    await expect(h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: "SMP-1" })).rejects.toThrow(ValidationError);
  });

  it("accepts a late transfer for an expired order", async () => {
    const { order } = await submitted({ paymentStatus: "expired" });
    await h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: "SMP-1" });
    expect(await h.orderRow(order.id)).toMatchObject({ paymentStatus: "paid", stage: "new" });
  });

  it("keeps the stage of an order the studio already started", async () => {
    const { order } = await submitted({ stage: "designing" });
    expect(await h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: "SMP-1" })).toMatchObject({ paymentStatus: "paid", stage: "designing" });
  });

  it("refuses a COD order", async () => {
    const order = await codOrder();
    await expect(h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: "SMP-1" })).rejects.toThrow(ValidationError);
  });

  it("validates the bank reference", async () => {
    const { order } = await submitted();
    await expect(h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: " " })).rejects.toThrow(ValidationError);
  });
});
