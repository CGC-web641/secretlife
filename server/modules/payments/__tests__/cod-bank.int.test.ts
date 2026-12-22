import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

const bankOrder = (overrides: Parameters<PaymentsHarness["order"]>[0] = {}) => h.order({ method: "bank", ...overrides });
const slip = async (orderId: string, overrides: Parameters<PaymentsHarness["f"]["makeUpload"]>[0] = {}) =>
  (await h.f.makeUpload({ purpose: "slip", ownerType: "order", ownerRef: orderId, mime: "application/pdf", width: null, height: null, ...overrides })).id;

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

describe("the slip on the staff order view", () => {
  const view = (rc: PaymentsHarness["owner"], orderId: string) => h.c.orders.query.get(rc, { orderId });

  it("shows the owner each slip once, newest first, with a thumbnail for a photo and none for a PDF", async () => {
    const order = await bankOrder();
    expect((await view(h.owner, order.id)).bankSlips).toEqual([]);
    const pdf = await slip(order.id, { thumbKey: null });
    const photo = await slip(order.id, { mime: "image/jpeg", thumbKey: "test/thumb/slip.webp" });
    for (const uploadId of [pdf, pdf, photo]) {
      await h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: order.number, uploadId });
      h.c.ports.clock.advance(60_000);
    }
    const slips = (await view(h.owner, order.id)).bankSlips;
    expect(slips?.map((s) => s.uploadId)).toEqual([photo, pdf]);
    expect(slips?.[0]?.thumbUrl).toContain("test/thumb/slip.webp");
    expect(slips?.[1]?.thumbUrl).toBeNull();
  });

  it("gives no slip for a card order, or to a designer while the order's personal data is hidden", async () => {
    const order = await bankOrder();
    await h.c.payments.offline.submitBankSlip(h.customer, { orderNumber: order.number, uploadId: await slip(order.id) });
    expect(await view(h.designer, order.id)).toMatchObject({ personalDataMasked: true, bankSlips: null });
    const { order: card } = await h.cardOrder();
    expect((await view(h.owner, card.id)).bankSlips).toBeNull();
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

  it("refuses a card order", async () => {
    const order = await h.order({ method: "card" });
    await expect(h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: "SMP-1" })).rejects.toThrow(ValidationError);
  });

  it("validates the bank reference", async () => {
    const { order } = await submitted();
    await expect(h.c.payments.offline.verifyBankPayment(h.owner, { orderNumber: order.number, bankRef: " " })).rejects.toThrow(ValidationError);
  });
});
