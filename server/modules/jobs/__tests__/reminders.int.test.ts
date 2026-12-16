import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orderEvents, orders, outbox, proofs, settings, shipments } from "@/server/db/schema";
import { DAY_MS, HOUR_MS } from "@/server/lib/time";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 12: proof reminders, review requests and the deadline digest.

let testDb: TestDb;
let c: TestContainer;
let f: Factories;
// 02:30 on 11 December in Colombo (still 10 December in UTC).
const NOW = "2026-12-10T21:00:00.000Z";

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: NOW });
  f = createFactories({ db: testDb.db, random: c.ports.random, clock: c.ports.clock });
});

const ago = (ms: number): Date => new Date(c.ports.clock.now().getTime() - ms);
const outboxOf = (type: string) => testDb.db.select().from(outbox).where(eq(outbox.type, type));
const proofRow = async (id: string) => (await testDb.db.select().from(proofs).where(eq(proofs.id, id)))[0];

describe("proof reminders", () => {
  const remind = () => c.jobs.runner.runJob("proof-reminders");

  it("reminds after 48 hours, again after 96, and never a third time", async () => {
    const proof = await f.makeProof({ sentAt: ago(49 * HOUR_MS) });
    expect(await remind()).toMatchObject({ stats: { queued: 1 } });
    expect(await proofRow(proof.id)).toMatchObject({ remindersSent: 1, lastRemindedAt: c.ports.clock.now() });
    expect(await remind()).toMatchObject({ stats: { queued: 0 } });
    c.ports.clock.advance(48 * HOUR_MS);
    expect(await remind()).toMatchObject({ stats: { queued: 1 } });
    c.ports.clock.advance(10 * DAY_MS);
    expect(await remind()).toMatchObject({ stats: { queued: 0 } });
    const queued = await outboxOf("proof.reminder");
    expect(queued.map((r) => r.dedupeKey).sort()).toEqual([`proof.reminder:${proof.id}:1`, `proof.reminder:${proof.id}:2`]);
    expect(queued[0]?.payload).toMatchObject({ proofId: proof.id, orderId: proof.orderId });
    const events = await testDb.db.select().from(orderEvents).where(and(eq(orderEvents.orderId, proof.orderId), eq(orderEvents.type, "proof.reminder_queued")));
    expect(events).toHaveLength(2);
  });

  it("waits until 48 hours have passed", async () => {
    await f.makeProof({ sentAt: ago(47 * HOUR_MS) });
    expect(await remind()).toMatchObject({ stats: { queued: 0 } });
  });

  it("sends nothing for a decided proof", async () => {
    const admin = await f.makeAdmin({ role: "owner" });
    await f.makeProof({ sentAt: ago(3 * DAY_MS), decision: "approved", decidedAt: ago(DAY_MS), decidedByType: "staff", decidedById: admin.id });
    expect(await remind()).toMatchObject({ stats: { queued: 0 } });
  });

  it("reminds only about the latest version, and not once its link has expired", async () => {
    const order = await f.makeOrder({ stage: "proof_sent" });
    const v1 = await f.makeProof({ order, sentAt: ago(4 * DAY_MS) });
    const v2 = await f.makeProof({ order, version: 2, sentAt: ago(3 * DAY_MS) });
    await f.makeProof({ sentAt: ago(20 * DAY_MS), expiresAt: ago(DAY_MS) });
    await remind();
    expect((await outboxOf("proof.reminder")).map((r) => r.payload["proofId"])).toEqual([v2.id]);
    expect((await proofRow(v1.id))?.remindersSent).toBe(0);
  });

  it("sends nothing when the order no longer waits on the customer", async () => {
    const order = await f.makeOrder({ stage: "cancelled" });
    await f.makeProof({ order, sentAt: ago(3 * DAY_MS) });
    expect(await remind()).toMatchObject({ stats: { queued: 0, skipped: 1 } });
  });

  it("is delivered as the reminder email by the outbox job", async () => {
    const customer = await f.makeCustomer({ fullName: "Nethmi Perera" });
    await f.makeProof({ order: await f.makeOrder({ customer, stage: "proof_sent" }), sentAt: ago(3 * DAY_MS) });
    c.ports.clock.set("2026-12-11T04:30:00.000Z"); // 10:00 Colombo: outside quiet hours
    await remind();
    await c.jobs.runner.runJob("outbox");
    expect(c.ports.email.sent.map((m) => m.to)).toEqual([customer.email]);
  });
});

describe("review requests", () => {
  const request = () => c.jobs.runner.runJob("review-requests");
  const setReviewLink = (url: string) => testDb.db.insert(settings).values({ key: "google_review_url", value: url, updatedAt: c.ports.clock.now() });

  async function shipped(shippedAgoMs: number, customer?: Awaited<ReturnType<Factories["makeCustomer"]>>) {
    const admin = await f.makeAdmin({ role: "owner" });
    const order = await f.makeOrder({ stage: "shipped", ...(customer ? { customer } : {}) });
    await testDb.db.insert(shipments).values({ id: c.ports.random.uuid(), orderId: order.id, courier: "Koombiyo", tracking: "KB1", shippedAt: ago(shippedAgoMs), shippedBy: admin.id });
    return order;
  }

  it("sends nothing while no review link is set", async () => {
    await shipped(6 * DAY_MS);
    expect(await request()).toMatchObject({ stats: { queued: 0, enabled: false } });
    expect(await outboxOf("review.request")).toHaveLength(0);
  });

  it("asks once, 5 days after shipping, when a review link is set", async () => {
    await setReviewLink("https://g.page/r/secretlife/review");
    const due = await shipped(5 * DAY_MS + HOUR_MS);
    await shipped(4 * DAY_MS);
    await shipped(20 * DAY_MS);
    expect(await request()).toMatchObject({ stats: { queued: 1, enabled: true } });
    expect(await request()).toMatchObject({ stats: { queued: 0 } });
    expect((await outboxOf("review.request")).map((r) => r.payload)).toEqual([{ orderId: due.id, number: due.number }]);
    expect(await testDb.db.select().from(orderEvents).where(eq(orderEvents.type, "order.review_requested"))).toHaveLength(1);
  });

  it("skips orders whose customer deleted their account", async () => {
    await setReviewLink("https://g.page/r/secretlife/review");
    const order = await shipped(6 * DAY_MS);
    await testDb.db.update(orders).set({ contactEmail: `deleted-${order.customerId}@deleted.invalid` }).where(eq(orders.id, order.id));
    expect(await request()).toMatchObject({ stats: { queued: 0 } });
  });
});

describe("deadline digest", () => {
  const digest = () => c.jobs.runner.runJob("deadline-alerts");

  it("lists orders due within 3 days (Colombo date) or late, before production, soonest first", async () => {
    const late = await f.makeOrder({ stage: "new", neededBy: "2026-12-10" });
    const soon = await f.makeOrder({ stage: "designing", neededBy: "2026-12-13" });
    const edge = await f.makeOrder({ stage: "proof_sent", neededBy: "2026-12-14" });
    await f.makeOrder({ stage: "designing", neededBy: "2026-12-15" }); // 4 days away
    await f.makeOrder({ stage: "production", neededBy: "2026-12-12" });
    await f.makeOrder({ stage: "shipped", neededBy: "2026-12-12" });
    await f.makeOrder({ stage: "new", neededBy: null });
    expect(await digest()).toMatchObject({ stats: { orders: 3, queued: true } });
    const [row] = await outboxOf("alert.deadline_digest");
    expect(row?.dedupeKey).toBe("alert.deadline_digest:2026-12-11");
    expect(row?.payload).toEqual({
      date: "2026-12-11",
      orders: [
        { number: late.number, neededBy: "2026-12-10", daysLeft: -1, stage: "new" },
        { number: soon.number, neededBy: "2026-12-13", daysLeft: 2, stage: "designing" },
        { number: edge.number, neededBy: "2026-12-14", daysLeft: 3, stage: "proof_sent" },
      ],
    });
  });

  it("sends one digest a day, and nothing when no order is close", async () => {
    expect(await digest()).toMatchObject({ stats: { orders: 0, queued: false } });
    await f.makeOrder({ stage: "new", neededBy: "2026-12-12" });
    await digest();
    await digest();
    expect(await outboxOf("alert.deadline_digest")).toHaveLength(1);
    c.ports.clock.advance(DAY_MS);
    await digest();
    expect(await outboxOf("alert.deadline_digest")).toHaveLength(2);
  });

  it("is emailed to the owner's alert address with order numbers and days left only", async () => {
    const order = await f.makeOrder({ stage: "new", neededBy: "2026-12-12" });
    await digest();
    await c.jobs.runner.runJob("outbox");
    const [mail] = c.ports.email.sent;
    expect(mail).toMatchObject({ to: "alerts@secretlife.test" });
    expect(mail?.text).toContain(`#${order.number}`);
    expect(mail?.text).toContain("1 day left");
    expect(mail?.text).not.toContain(order.contactEmail);
    expect(mail?.text).not.toContain(order.address);
  });
});
