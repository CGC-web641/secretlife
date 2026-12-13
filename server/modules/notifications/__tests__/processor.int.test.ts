import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { outbox, settings } from "@/server/db/schema";
import { InternalError } from "@/server/lib/errors";
import { outboxTokenContext } from "@/server/lib/outbox/outbox";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { BACKOFF_MS } from "../domain/schedule";

// Prompt 11: delivery of outbox messages (send, redact, back off, give up, leases, limits).

let testDb: TestDb;
let c: TestContainer;
let f: Factories;

const DAYTIME = "2026-12-10T04:30:00.000Z"; // 10:00 in Colombo

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: DAYTIME });
  f = createFactories({ db: testDb.db, random: c.ports.random, clock: c.ports.clock });
});

const enqueue = (type: string, payload: Record<string, unknown>, dedupeKey?: string) =>
  c.ports.tx.run((tx) => c.ports.outbox.enqueue(tx, { type, payload, ...(dedupeKey ? { dedupeKey } : {}) }));
const rows = () => testDb.db.select().from(outbox).orderBy(outbox.createdAt);
const rowOf = async (type: string) => (await testDb.db.select().from(outbox).where(eq(outbox.type, type)))[0];

async function shippedOrder() {
  const customer = await f.makeCustomer({ fullName: "Nethmi Perera" });
  return f.makeOrder({ customer, stage: "shipped" });
}

describe("outbox processor", () => {
  it("sends a pending message to the customer and marks it sent", async () => {
    const order = await shippedOrder();
    await enqueue("order.shipped", { orderId: order.id, number: order.number, courier: "Koombiyo", tracking: "KB123456" });
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 1 });
    expect(c.ports.email.sent).toHaveLength(1);
    expect(c.ports.email.sent[0]).toMatchObject({ to: order.contactEmail, subject: `Order #${order.number} is on its way`, replyTo: "hello@secretlife.lk" });
    expect(c.ports.email.sent[0]?.html).toContain(`https://secretlife.test/account/orders/${order.number}`);
    expect(await rowOf("order.shipped")).toMatchObject({ status: "sent", sentAt: c.ports.clock.now(), attempts: 0 });
  });

  it("emails an email-channel proof link, then redacts the token", async () => {
    const order = await shippedOrder();
    const proofId = c.ports.random.uuid();
    const tokenEnc = await c.ports.secretBox.encrypt("tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE", outboxTokenContext("proof.sent", proofId));
    await enqueue("proof.sent", { proofId, orderId: order.id, number: order.number, version: 1, channel: "email", tokenEnc });
    await c.notifications.processor.process();
    expect(c.ports.email.sent[0]?.text).toContain("https://secretlife.test/proof/tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE");
    const row = await rowOf("proof.sent");
    expect(row?.payload["tokenEnc"]).toBe("[redacted]");
    expect(JSON.stringify(row?.payload)).not.toContain(tokenEnc);
  });

  it("sends nothing for a WhatsApp proof (the studio sends it), but still closes the row", async () => {
    const order = await shippedOrder();
    const proofId = c.ports.random.uuid();
    const tokenEnc = await c.ports.secretBox.encrypt("tok", outboxTokenContext("proof.sent", proofId));
    await enqueue("proof.sent", { proofId, orderId: order.id, number: order.number, version: 1, channel: "whatsapp", tokenEnc });
    expect(await c.notifications.processor.process()).toMatchObject({ skipped: 1 });
    expect(c.ports.email.sent).toHaveLength(0);
    expect((await rowOf("proof.sent"))?.payload["tokenEnc"]).toBe("[redacted]");
  });

  it("sends the customer and the studio a different email when a payment succeeds", async () => {
    const order = await shippedOrder();
    await enqueue("payment.succeeded", { orderId: order.id, number: order.number, method: "card" });
    await c.notifications.processor.process();
    expect(c.ports.email.sent.map((m) => m.to)).toEqual([order.contactEmail, "hello@secretlife.lk"]);
    expect(c.ports.email.sent[1]?.subject).toBe(`Paid: order #${order.number}`);
  });

  it("backs off 1 m, 5 m, 30 m, 2 h and 12 h, then gives up and alerts the owner once", async () => {
    // The 12 h wait ends after midnight in Colombo: keep quiet hours out of this test.
    await testDb.db.insert(settings).values({ key: "quiet_hours_enabled", value: false, updatedAt: c.ports.clock.now() });
    const order = await shippedOrder();
    await enqueue("order.shipped", { orderId: order.id, number: order.number, courier: "Koombiyo", tracking: "KB123456" });
    const send = vi.spyOn(c.ports.email, "send").mockRejectedValue(new InternalError("Resend responded with HTTP 500"));
    for (const [i, wait] of BACKOFF_MS.entries()) {
      expect(await c.notifications.processor.process()).toMatchObject({ retrying: 1 });
      const row = await rowOf("order.shipped");
      expect(row).toMatchObject({ status: "pending", attempts: i + 1, lastError: "InternalError: Resend responded with HTTP 500" });
      expect(row?.nextAttemptAt.getTime()).toBe(c.ports.clock.now().getTime() + wait);
      expect(await c.notifications.processor.process()).toMatchObject({ retrying: 0 }); // not due yet
      c.ports.clock.advance(wait);
    }
    expect(await c.notifications.processor.process()).toMatchObject({ dead: 1 });
    expect(await rowOf("order.shipped")).toMatchObject({ status: "dead", attempts: 6 });
    send.mockRestore();
    const alerts = (await rows()).filter((r) => r.type === "alert.outbox_dead");
    expect(alerts).toHaveLength(1);
    expect(JSON.stringify(alerts[0]?.payload)).not.toContain(order.contactEmail);
    await c.notifications.processor.process();
    expect(c.ports.email.sent.map((m) => m.to)).toEqual(["alerts@secretlife.test"]);
  });

  it("doesn't alert about a dead alert (no loops)", async () => {
    await enqueue("alert.payment_review", { orderId: c.ports.random.uuid(), number: "SL2051", reason: "amount_mismatch" });
    vi.spyOn(c.ports.email, "send").mockRejectedValue(new InternalError("down"));
    for (let i = 0; i < 6; i += 1) {
      await c.notifications.processor.process();
      c.ports.clock.advance(13 * 60 * 60_000);
    }
    expect((await rows()).map((r) => [r.type, r.status])).toEqual([["alert.payment_review", "dead"]]);
  });

  it("gives up at once on an unknown type or a bad payload", async () => {
    await enqueue("order.mystery", { orderId: "x" });
    await enqueue("order.shipped", { orderId: "not-a-uuid" });
    expect(await c.notifications.processor.process()).toMatchObject({ dead: 2 });
    expect((await rowOf("order.mystery"))?.lastError).toContain("Unknown message type");
  });

  it("leaves job-handled types for the job runner", async () => {
    await enqueue("payment.retrieval_check", { attemptId: c.ports.random.uuid() });
    await enqueue("customer.deleted", { customerId: c.ports.random.uuid() });
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 0, dead: 0 });
    expect((await rows()).every((r) => r.status === "pending")).toBe(true);
  });

  it("respects the limit, oldest first", async () => {
    const order = await shippedOrder();
    for (let i = 0; i < 3; i += 1) {
      await enqueue("payment.failed", { orderId: order.id, number: order.number, statusCode: -2 }, `payment.failed:${i}`);
      c.ports.clock.advance(1000);
    }
    expect(await c.notifications.processor.process({ limit: 2 })).toMatchObject({ sent: 2 });
    expect((await rows()).map((r) => r.status)).toEqual(["sent", "sent", "pending"]);
  });

  it("never sends one row twice when two runs overlap (the lease keeps a claimed row)", async () => {
    const order = await shippedOrder();
    await enqueue("payment.failed", { orderId: order.id, number: order.number, statusCode: -2 });
    const [a, b] = await Promise.all([c.notifications.processor.process(), c.notifications.processor.process()]);
    expect((a?.sent ?? 0) + (b?.sent ?? 0)).toBe(1);
    expect(c.ports.email.sent).toHaveLength(1);
  });

  it("reclaims a row whose processor died mid-send once the lease runs out", async () => {
    const order = await shippedOrder();
    await enqueue("payment.failed", { orderId: order.id, number: order.number, statusCode: -2 });
    await testDb.db.update(outbox).set({ status: "processing", nextAttemptAt: new Date(c.ports.clock.now().getTime() + 5 * 60_000) });
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 0 });
    c.ports.clock.advance(5 * 60_000);
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 1 });
  });

  it("holds customer messages during quiet hours, but not payment messages", async () => {
    c.ports.clock.set("2026-12-10T18:00:00.000Z"); // 23:30 Colombo
    const order = await shippedOrder();
    await enqueue("order.shipped", { orderId: order.id, number: order.number, courier: "Koombiyo", tracking: "KB123456" });
    await enqueue("payment.succeeded", { orderId: order.id, number: order.number, method: "bank" });
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 1, postponed: 1 });
    expect(await rowOf("order.shipped")).toMatchObject({ status: "pending", attempts: 0, nextAttemptAt: new Date("2026-12-11T01:30:00.000Z") });
  });

  it("sends at night when the owner turned quiet hours off", async () => {
    c.ports.clock.set("2026-12-10T18:00:00.000Z");
    await testDb.db.insert(settings).values({ key: "quiet_hours_enabled", value: false, updatedAt: c.ports.clock.now() });
    const order = await shippedOrder();
    await enqueue("order.shipped", { orderId: order.id, number: order.number, courier: "Koombiyo", tracking: "KB123456" });
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 1 });
  });

  it("uses one idempotency key per row and recipient, so a retry after a partial send doesn't duplicate", async () => {
    const order = await shippedOrder();
    await enqueue("payment.succeeded", { orderId: order.id, number: order.number, method: "card" });
    const real = c.ports.email.send.bind(c.ports.email);
    let calls = 0;
    vi.spyOn(c.ports.email, "send").mockImplementation((message) => (++calls === 2 ? Promise.reject(new InternalError("down")) : real(message)));
    await c.notifications.processor.process();
    c.ports.clock.advance(BACKOFF_MS[0] ?? 0);
    await c.notifications.processor.process();
    expect(c.ports.email.sent.map((m) => m.to)).toEqual([order.contactEmail, "hello@secretlife.lk"]);
  });
});
