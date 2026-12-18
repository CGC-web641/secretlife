import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, outbox } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, ForbiddenError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { MESSAGE_PAGE_SIZE } from "../message-log.service";

// Prompt 11: the owner's message log and retries of messages that gave up.

let testDb: TestDb;
let c: TestContainer;
let f: Factories;
let owner: RequestContext;
let designer: RequestContext;
const anonymous = testRequestContext({ type: "anonymous" });

const NOW = "2026-12-10T04:30:00.000Z"; // 10:00 in Colombo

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
  const ownerRow = await f.makeAdmin({ role: "owner" });
  const designerRow = await f.makeAdmin({ role: "designer" });
  owner = testRequestContext({ type: "admin", id: ownerRow.id as AdminUserId, role: "owner" });
  designer = testRequestContext({ type: "admin", id: designerRow.id as AdminUserId, role: "designer" });
});

const log = () => c.notifications.messages;

async function insertRow(overrides: Partial<typeof outbox.$inferInsert> = {}): Promise<string> {
  const id = c.ports.random.uuid();
  await testDb.db.insert(outbox).values({
    id, type: "order.shipped", payload: { orderId: c.ports.random.uuid(), number: "SL2051", tokenEnc: "secret" },
    status: "pending", nextAttemptAt: c.ports.clock.now(), createdAt: c.ports.clock.now(), ...overrides,
  });
  return id;
}

const at = (iso: string) => new Date(iso);

describe("message log", () => {
  it("lists messages newest first with counts per status, and nothing of the payload but the order number", async () => {
    await insertRow({ status: "sent", createdAt: at("2026-12-09T10:00:00Z"), sentAt: at("2026-12-09T10:01:00Z") });
    await insertRow({ type: "payment.failed", status: "dead", attempts: 6, lastError: "InternalError: provider down", createdAt: at("2026-12-10T01:00:00Z") });
    await insertRow({ type: "alert.outbox_dead", payload: { messageId: "x", messageType: "payment.failed" }, createdAt: at("2026-12-10T02:00:00Z") });
    const page = await log().list(owner, {});
    expect(page.items.map((i) => i.type)).toEqual(["alert.outbox_dead", "payment.failed", "order.shipped"]);
    expect(page.counts).toEqual({ pending: 1, processing: 0, sent: 1, failed: 0, dead: 1 });
    expect(page.nextBefore).toBeNull();
    expect(page.items[1]).toMatchObject({ status: "dead", attempts: 6, orderNumber: "SL2051", lastError: "InternalError: provider down", sentAt: null });
    expect(page.items[0]?.orderNumber).toBeNull();
    expect(JSON.stringify(page)).not.toContain("secret");
    expect(page.items[0]).not.toHaveProperty("payload");
  });

  it("filters by status", async () => {
    await insertRow({ status: "sent" });
    const dead = await insertRow({ status: "dead", attempts: 6 });
    const page = await log().list(owner, { status: "dead" });
    expect(page.items.map((i) => i.id)).toEqual([dead]);
  });

  it("pages 50 at a time without skipping rows queued at the same instant", async () => {
    const ids = new Set<string>();
    for (let i = 0; i < MESSAGE_PAGE_SIZE + 5; i++) ids.add(await insertRow());
    const first = await log().list(owner, {});
    expect(first.items).toHaveLength(MESSAGE_PAGE_SIZE);
    expect(first.nextBefore).not.toBeNull();
    const second = await log().list(owner, { before: first.nextBefore ?? undefined });
    expect(second.items).toHaveLength(5);
    expect(second.nextBefore).toBeNull();
    const seen = [...first.items, ...second.items].map((i) => i.id);
    expect(new Set(seen)).toEqual(ids);
  });

  it("rejects a malformed cursor or status", async () => {
    await expect(log().list(owner, { before: { createdAt: "yesterday", id: "x" } })).rejects.toBeInstanceOf(ValidationError);
    await expect(log().list(owner, { status: "lost" })).rejects.toBeInstanceOf(ValidationError);
    await expect(log().list(owner, { extra: 1 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("is for the owner only", async () => {
    await expect(log().list(anonymous, {})).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(log().list(designer, {})).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("retrying a message that gave up", () => {
  it("queues it again with a fresh attempt count, audits it, and the processor then sends it", async () => {
    const customer = await f.makeCustomer({ fullName: "Nethmi Perera" });
    const order = await f.makeOrder({ customer, stage: "shipped" });
    const id = await insertRow({
      payload: { orderId: order.id, number: order.number, courier: "Koombiyo", tracking: "KB1" },
      status: "dead", attempts: 6, lastError: "InternalError: provider down", nextAttemptAt: at("2026-12-01T00:00:00Z"),
    });
    expect(await log().retry(owner, { id })).toEqual({ id });
    const [row] = await testDb.db.select().from(outbox).where(eq(outbox.id, id));
    expect(row).toMatchObject({ status: "pending", attempts: 0, lastError: null, nextAttemptAt: c.ports.clock.now() });
    const audits = await testDb.db.select().from(auditLog).where(eq(auditLog.action, "messages.retried"));
    expect(audits).toMatchObject([{ entityType: "outbox", entityId: id, actorType: "admin" }]);
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 1 });
    expect(c.ports.email.sent[0]?.to).toBe(order.contactEmail);
  });

  it("refuses a message that has not given up (it is still on its way or already sent)", async () => {
    for (const status of ["pending", "processing", "sent", "failed"] as const) {
      const id = await insertRow({ status });
      await expect(log().retry(owner, { id })).rejects.toBeInstanceOf(ConflictError);
    }
    expect(await testDb.db.select().from(auditLog).where(eq(auditLog.action, "messages.retried"))).toHaveLength(0);
  });

  it("refuses an unknown id as a conflict and a malformed one as invalid", async () => {
    await expect(log().retry(owner, { id: c.ports.random.uuid() })).rejects.toBeInstanceOf(ConflictError);
    await expect(log().retry(owner, { id: "nope" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("is for the owner only", async () => {
    const id = await insertRow({ status: "dead", attempts: 6 });
    await expect(log().retry(anonymous, { id })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(log().retry(designer, { id })).rejects.toBeInstanceOf(ForbiddenError);
    const [row] = await testDb.db.select().from(outbox).where(eq(outbox.id, id));
    expect(row?.status).toBe("dead");
  });
});
