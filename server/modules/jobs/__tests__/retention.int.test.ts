import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, cspReports, orders, rateLimits, securityCounters, shipments, uploads } from "@/server/db/schema";
import { ForbiddenError } from "@/server/lib/errors";
import { DAY_MS, HOUR_MS } from "@/server/lib/time";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 12: the retention job (photos, unfinished uploads, deleted customers, old addresses, system rows).

let testDb: TestDb;
let c: TestContainer;
let f: Factories;
const system = testRequestContext({ type: "system", job: "retention" });

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: "2026-12-10T21:00:00.000Z" });
  f = createFactories({ db: testDb.db, random: c.ports.random, clock: c.ports.clock });
});

const now = (): number => c.ports.clock.now().getTime();
const run = () => c.jobs.runner.runJob("retention");
const uploadRow = async (id: string) => (await testDb.db.select().from(uploads).where(eq(uploads.id, id)))[0];
const bytes = new Uint8Array([1, 2, 3]);

async function storedUpload(overrides: Parameters<Factories["makeUpload"]>[0]) {
  const upload = await f.makeUpload(overrides);
  await c.ports.storage.put({ bucket: "private", key: upload.key }, bytes, { contentType: "image/jpeg" });
  return upload;
}

async function shippedOrder(shippedAgoMs: number) {
  const admin = await f.makeAdmin({ role: "owner" });
  const order = await f.makeOrder({ stage: "shipped", apartment: "Flat 2", postalCode: "10250" });
  await testDb.db.insert(shipments).values({ id: c.ports.random.uuid(), orderId: order.id, courier: "Koombiyo", tracking: "KB1", shippedAt: new Date(now() - shippedAgoMs), shippedBy: admin.id });
  return order;
}

describe("files", () => {
  it("deletes files past delete_after (object and row), and keeps the rest", async () => {
    const due = await storedUpload({ deleteAfter: new Date(now() - HOUR_MS) });
    const keep = await storedUpload({ deleteAfter: new Date(now() + DAY_MS) });
    const noDate = await storedUpload({ deleteAfter: null });
    expect(await run()).toMatchObject({ status: "succeeded", stats: { filesPurged: 1 } });
    expect(await c.ports.storage.head({ bucket: "private", key: due.key })).toBeNull();
    expect((await uploadRow(due.id))?.status).toBe("deleted");
    expect(await c.ports.storage.head({ bucket: "private", key: keep.key })).not.toBeNull();
    expect((await uploadRow(noDate.id))?.status).toBe("verified");
    expect((await testDb.db.select().from(auditLog).where(eq(auditLog.action, "media.purged")))[0]).toMatchObject({ actorType: "system", actorId: "retention" });
  });

  it("deletes an upload left pending for more than 24 hours (its delete_after is set when it's requested)", async () => {
    const stale = await storedUpload({ status: "pending", mime: null, verifiedAt: null, deleteAfter: new Date(now() - 1) });
    expect(await run()).toMatchObject({ stats: { filesPurged: 1 } });
    expect((await uploadRow(stale.id))?.status).toBe("deleted");
  });

  it("schedules and deletes a deleted customer's own files", async () => {
    const customer = await f.makeCustomer();
    const own = await storedUpload({ ownerType: "customer", ownerRef: customer.id, deleteAfter: null });
    await c.ports.tx.run((tx) => c.ports.outbox.enqueue(tx, { type: "customer.deleted", payload: { customerId: customer.id }, dedupeKey: `customer.deleted:${customer.id}` }));
    expect(await run()).toMatchObject({ stats: { customersForgotten: 1, filesPurged: 1 } });
    expect((await uploadRow(own.id))?.status).toBe("deleted");
    expect(c.ports.email.sent).toHaveLength(0);
  });

  it("purges no more than the limit in one call", async () => {
    for (let i = 0; i < 3; i++) await storedUpload({ deleteAfter: new Date(now() - HOUR_MS) });
    expect(await c.uploads.lifecycle.purgeDue(system, 2)).toEqual({ purged: 2 });
    expect(await c.uploads.lifecycle.purgeDue(system, 2)).toEqual({ purged: 1 });
  });
});

describe("addresses", () => {
  it("anonymises the street address 2 years after shipping, keeping city and district", async () => {
    const old = await shippedOrder(731 * DAY_MS);
    const recent = await shippedOrder(700 * DAY_MS);
    expect(await run()).toMatchObject({ stats: { addressesAnonymised: 1 } });
    const [oldRow] = await testDb.db.select().from(orders).where(eq(orders.id, old.id));
    expect(oldRow).toMatchObject({ address: "Removed", apartment: null, postalCode: null, city: old.city, district: old.district, totalCents: old.totalCents });
    const [recentRow] = await testDb.db.select().from(orders).where(eq(orders.id, recent.id));
    expect(recentRow).toMatchObject({ address: recent.address, apartment: "Flat 2", postalCode: "10250" });
    expect((await testDb.db.select().from(auditLog).where(eq(auditLog.action, "order.address_anonymised"))).map((a) => a.entityId)).toEqual([old.id]);
  });

  it("is idempotent", async () => {
    await shippedOrder(800 * DAY_MS);
    await run();
    expect(await run()).toMatchObject({ stats: { addressesAnonymised: 0 } });
  });

  it("refuses anyone but the system", async () => {
    const owner = testRequestContext({ type: "admin", id: (await f.makeAdmin({ role: "owner" })).id as never, role: "owner" });
    await expect(c.orders.addressRetention.anonymiseOldAddresses(owner, { limit: 5 })).rejects.toThrow(ForbiddenError);
  });
});

describe("system rows", () => {
  it("deletes rate-limit windows older than 2 days and CSP reports older than 90 days", async () => {
    const at = (ms: number) => new Date(now() - ms);
    await testDb.db.insert(rateLimits).values([
      { key: "old-1", windowStart: at(3 * DAY_MS), count: 1 },
      { key: "old-2", windowStart: at(2 * DAY_MS + HOUR_MS), count: 4 },
      { key: "fresh", windowStart: at(HOUR_MS), count: 2 },
    ]);
    const csp = (id: string, lastSeenAgo: number) => ({ id, directive: "img-src", blockedUri: `https://x.test/${id}`, documentUri: "https://secretlife.test/", firstSeen: at(lastSeenAgo + DAY_MS), lastSeen: at(lastSeenAgo) });
    await testDb.db.insert(cspReports).values([csp(c.ports.random.uuid(), 91 * DAY_MS), csp(c.ports.random.uuid(), 10 * DAY_MS)]);
    expect(await run()).toMatchObject({ stats: { rateLimitRows: 2, cspReports: 1, partial: false } });
    expect((await testDb.db.select().from(rateLimits).orderBy(asc(rateLimits.key))).map((r) => r.key)).toEqual(["fresh"]);
    expect(await testDb.db.select().from(cspReports)).toHaveLength(1);
  });

  it("deletes security counter windows older than 30 days", async () => {
    const at = (ms: number) => new Date(now() - ms);
    await testDb.db.insert(securityCounters).values([
      { event: "rate_limited", windowStart: at(31 * DAY_MS), count: 9 },
      { event: "otp_sent", windowStart: at(31 * DAY_MS), count: 3 },
      { event: "rate_limited", windowStart: at(DAY_MS), count: 1 },
    ]);
    expect(await run()).toMatchObject({ stats: { securityCounters: 2, partial: false } });
    expect(await testDb.db.select().from(securityCounters)).toHaveLength(1);
  });
});
