import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createFactories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 13: the owner's audit-log viewer and its CSV export. "Now" starts at 10:00 Colombo on
// 10 Dec 2026; each recorded entry is one hour after the previous one.

let testDb: TestDb;
let c: TestContainer;
let owner: RequestContext;
let designer: RequestContext;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: "2026-12-10T04:30:00.000Z" });
  const f = createFactories({ db: testDb.db, random: c.ports.random, clock: c.ports.clock });
  owner = testRequestContext({ type: "admin", id: (await f.makeAdmin({ role: "owner" })).id as AdminUserId, role: "owner" });
  designer = testRequestContext({ type: "admin", id: (await f.makeAdmin({ role: "designer" })).id as AdminUserId, role: "designer" });
});

async function record(rc: RequestContext, action: string, entity: { type: string; id?: string }, details: Record<string, unknown> = {}): Promise<void> {
  await c.ports.tx.run((tx) => c.ports.audit.record(tx, rc, { action, entityType: entity.type, ...(entity.id ? { entityId: entity.id } : {}), details }));
  c.ports.clock.advance(3_600_000);
}

async function seed(): Promise<void> {
  await record(owner, "settings.updated", { type: "settings", id: "delivery_fee_cents" }, { before: 40_000, after: 45_000 });
  await record(testRequestContext({ type: "system", job: "expire-orders" }), "payment.expired", { type: "order", id: "o-1" });
  await record(testRequestContext({ type: "payhere" }), "payment.notify_applied", { type: "order", id: "o-1" });
  await record(designer, "order.stage_changed", { type: "order", id: "o-2" }, { from: "new", to: "designing" });
  await record(owner, "payment_x.other", { type: "order", id: "o-3" }); // "_" must not act as a wildcard
}

const list = (raw: unknown = {}, rc = owner) => c.audit.viewer.list(rc, raw);

describe("audit log list", () => {
  it("lists entries newest first with their before/after details", async () => {
    await seed();
    const { items } = await list();
    expect(items.map((e) => e.action)).toEqual(["payment_x.other", "order.stage_changed", "payment.notify_applied", "payment.expired", "settings.updated"]);
    expect(items.at(-1)).toMatchObject({ actorType: "admin", entityType: "settings", entityId: "delivery_fee_cents", details: { before: 40_000, after: 45_000 } });
  });

  it("filters by actor type, actor id, action prefix and entity", async () => {
    await seed();
    expect((await list({ actorType: "system" })).items.map((e) => e.action)).toEqual(["payment.expired"]);
    expect((await list({ actorType: "system", actorId: "expire-orders" })).items).toHaveLength(1);
    expect((await list({ action: "payment." })).items.map((e) => e.action)).toEqual(["payment.notify_applied", "payment.expired"]);
    expect((await list({ entityType: "order", entityId: "o-1" })).items).toHaveLength(2);
    expect((await list({ actorType: "admin", action: "order" })).items.map((e) => e.action)).toEqual(["order.stage_changed"]);
  });

  it("filters by Colombo date range, both ends inclusive", async () => {
    await record(owner, "settings.updated", { type: "settings", id: "a" }); // 10 Dec 10:00
    c.ports.clock.set("2026-12-11T18:29:00.000Z"); // 11 Dec 23:59 Colombo
    await record(owner, "settings.updated", { type: "settings", id: "b" });
    c.ports.clock.set("2026-12-11T18:30:00.000Z"); // 12 Dec 00:00 Colombo
    await record(owner, "settings.updated", { type: "settings", id: "c" });
    expect((await list({ from: "2026-12-11", to: "2026-12-11" })).items.map((e) => e.entityId)).toEqual(["b"]);
    expect((await list({ from: "2026-12-10", to: "2026-12-11" })).items.map((e) => e.entityId)).toEqual(["b", "a"]);
    await expect(list({ from: "2026-12-12", to: "2026-12-11" })).rejects.toThrow(ValidationError);
  });

  it("pages with a cursor, entries recorded in the same instant included", async () => {
    for (let i = 0; i < 3; i++) await c.ports.tx.run((tx) => c.ports.audit.record(tx, owner, { action: "settings.updated", entityType: "settings", entityId: `same-${i}` }));
    await seed();
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof list>> = await list({ limit: 3, ...(cursor ? { cursor } : {}) });
      seen.push(...page.items.map((e) => e.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(8);
    expect(new Set(seen).size).toBe(8);
    await expect(list({ cursor: "not-a-cursor" })).rejects.toThrow(ValidationError);
  });

  it("refuses bad filters (strict schema)", async () => {
    await expect(list({ action: "payment%" })).rejects.toThrow(ValidationError);
    await expect(list({ actorType: "root" })).rejects.toThrow(ValidationError);
    await expect(list({ sql: "drop table audit_log" })).rejects.toThrow(ValidationError);
  });
});

describe("audit CSV export", () => {
  it("exports the range as CSV with formula prefixes neutralised, and audits the export", async () => {
    await record(owner, "settings.updated", { type: "settings", id: "=HYPERLINK(\"http://evil\")" }, { note: "a,b" });
    const result = await c.audit.viewer.exportCsv(owner, { from: "2026-12-10", to: "2026-12-10" });
    expect(result).toMatchObject({ fileName: "secretlife-audit-2026-12-10-to-2026-12-10.csv", rows: 1, truncated: false });
    const [header, line] = result.csv.split("\r\n");
    expect(header).toBe("occurred_at,actor_type,actor_id,action,entity_type,entity_id,request_id,ip,details");
    expect(line).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(line).toContain(`"{""note"":""a,b""}"`);
    const [exported] = await testDb.db.select().from(auditLog).where(eq(auditLog.action, "audit.exported"));
    expect(exported).toMatchObject({ actorType: "admin", actorId: owner.actor.type === "admin" ? owner.actor.id : "", details: { from: "2026-12-10", to: "2026-12-10", rows: 1 } });
  });

  it("refuses a range longer than 92 days", async () => {
    await expect(c.audit.viewer.exportCsv(owner, { from: "2026-01-01", to: "2026-12-10" })).rejects.toThrow(ValidationError);
    expect(await testDb.db.select().from(auditLog)).toHaveLength(0);
  });
});

describe("access", () => {
  it.each([["designer", ForbiddenError], ["anonymous", UnauthorizedError]] as const)("is owner only: refuses the %s", async (who, error) => {
    const rc = who === "designer" ? designer : testRequestContext();
    await expect(list({}, rc)).rejects.toThrow(error);
    await expect(c.audit.viewer.exportCsv(rc, { from: "2026-12-10", to: "2026-12-10" })).rejects.toThrow(error);
    // The guard audits the refusal itself; no export happened.
    expect(await testDb.db.select().from(auditLog).where(eq(auditLog.action, "audit.exported"))).toHaveLength(0);
  });
});
