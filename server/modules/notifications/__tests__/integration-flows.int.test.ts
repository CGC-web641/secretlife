import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { outbox } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import { outboxTokenContext } from "@/server/lib/outbox/outbox";
import { createCheckoutHarness, newKey, type CheckoutHarness } from "@/server/modules/checkout/__tests__/checkout-harness";
import { signedNotify } from "@/server/modules/payments/__tests__/payments-harness";
import { PROOF_BYTES } from "@/server/modules/proofs/__tests__/proofs-harness";
import { PRODUCTION_STEPS } from "@/shared/schemas/orders";
import { testRequestContext } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 11: one card order through the real services, delivering the outbox after each step.
// The customer gets each message once, in order; the studio gets its notices; nothing is left over.

let testDb: TestDb;
let h: CheckoutHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCheckoutHarness(testDb.db);
});

async function deliver(): Promise<void> {
  await h.c.notifications.processor.process();
}

describe("a card order's messages, end to end", () => {
  it("order received → paid → proof → approved → shipped, each sent once", async () => {
    const ownerRow = await h.f.makeAdmin({ role: "owner" });
    const owner = testRequestContext({ type: "admin", id: ownerRow.id as AdminUserId, role: "owner" });
    const payhere = testRequestContext({ type: "payhere" });

    const placed = await h.c.checkout.orders.createOrder(h.rc, h.input([await h.line()], { paymentMethod: "card", idempotencyKey: newKey() }), h.cart);
    if (placed.next.type !== "payhere") throw new Error("expected a PayHere hand-off");
    const [order] = await h.orders();
    if (!order) throw new Error("no order");
    await deliver();

    const fields = placed.next.fields;
    await h.c.payments.notify.handle(payhere, signedNotify({ orderId: String(fields["order_id"]), amount: String(fields["amount"]), statusCode: "2" }));
    // PayHere sometimes repeats the notify: the customer still hears about it once.
    await h.c.payments.notify.handle(payhere, signedNotify({ orderId: String(fields["order_id"]), amount: String(fields["amount"]), statusCode: "2" }));
    await deliver();

    await h.c.orders.workflow.startDesign(owner, { orderId: order.id });
    const upload = await h.f.makeUpload({ purpose: "proof", ownerType: "order", ownerRef: order.id, mime: "image/jpeg", status: "verified" });
    await h.c.ports.storage.put({ bucket: "private", key: upload.key }, PROOF_BYTES, { contentType: "image/jpeg" });
    const sent = await h.c.proofs.sending.send(owner, { orderId: order.id, uploadId: upload.id, channel: "email", message: "Here is your proof." });
    const [proofRow] = await testDb.db.select().from(outbox).where(eq(outbox.dedupeKey, `proof.sent:${sent.proofId}`));
    const token = await h.c.ports.secretBox.decrypt(String(proofRow?.payload["tokenEnc"]), outboxTokenContext("proof.sent", sent.proofId));
    await deliver();

    await h.c.proofs.decisions.decideByToken(h.rc, { token, decision: "approved" });
    await deliver();

    for (const step of PRODUCTION_STEPS) await h.c.orders.workflow.toggleProductionCheck(owner, { orderId: order.id, step, done: true });
    await h.c.orders.shipping.ship(owner, { orderId: order.id, courier: "Koombiyo", tracking: "KB55120934", notifyCustomer: true });
    await deliver();

    const toCustomer = h.c.ports.email.sent.filter((m) => m.to === order.contactEmail).map((m) => m.subject);
    expect(toCustomer).toEqual([
      `We've received your order #${order.number}`,
      `Payment received for order #${order.number}`,
      `Your design proof for order #${order.number} is ready`,
      `Order #${order.number} is on its way`,
    ]);
    const toStudio = h.c.ports.email.sent.filter((m) => m.to === "hello@secretlife.lk").map((m) => m.subject);
    expect(toStudio).toHaveLength(2); // paid (card), proof approved
    expect(toStudio.join(" | ")).toContain(order.number);

    const rows = await testDb.db.select({ type: outbox.type, status: outbox.status, payload: outbox.payload }).from(outbox);
    const emailRows = rows.filter((r) => r.type !== "payment.retrieval_check");
    expect(emailRows.every((r) => r.status === "sent")).toBe(true);
    expect(rows.filter((r) => r.type === "payment.succeeded")).toHaveLength(1);
    expect(rows.find((r) => r.type === "proof.sent")?.payload["tokenEnc"]).toBe("[redacted]");
    expect(JSON.stringify(h.c.ports.email.sent)).toContain(`/proof/${token}`);
  });
});
