import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let c: TestContainer;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { actor: { type: "admin", id: "a-1" as AdminUserId, role: "owner" } });
});

describe("DrizzleAuditLog", () => {
  it("records actor, request and details inside the caller's transaction", async () => {
    await c.ports.tx.run((tx) =>
      c.ports.audit.record(tx, c.rc, {
        action: "order.stage_changed",
        entityType: "order",
        entityId: "o-1",
        details: { from: "new", to: "designing" },
      }),
    );
    const rows = await testDb.db.select().from(auditLog);
    expect(rows).toEqual([
      {
        id: expect.any(String),
        occurredAt: c.ports.clock.now(),
        actorType: "admin",
        actorId: "a-1",
        action: "order.stage_changed",
        entityType: "order",
        entityId: "o-1",
        requestId: c.rc.requestId,
        ip: c.rc.ip,
        userAgent: c.rc.userAgent,
        details: { from: "new", to: "designing" },
      },
    ]);
  });

  it("disappears with the transaction when the business change fails", async () => {
    await expect(
      c.ports.tx.run(async (tx) => {
        await c.ports.audit.record(tx, c.rc, { action: "order.cancelled", entityType: "order" });
        throw new Error("business rule failed");
      }),
    ).rejects.toThrow("business rule failed");
    await expect(testDb.db.select().from(auditLog)).resolves.toHaveLength(0);
  });

  it("is append-only: updates and deletes are refused by the database", async () => {
    await c.ports.tx.run((tx) => c.ports.audit.record(tx, c.rc, { action: "admin.login", entityType: "admin" }));
    await expect(testDb.db.update(auditLog).set({ action: "admin.tampered" })).rejects.toThrow();
    await expect(testDb.db.delete(auditLog)).rejects.toThrow();
    await expect(testDb.db.select().from(auditLog)).resolves.toHaveLength(1);
  });

  it("rejects badly formed action names", async () => {
    await expect(
      c.ports.tx.run((tx) => c.ports.audit.record(tx, c.rc, { action: "Order Changed", entityType: "order" })),
    ).rejects.toThrow();
  });
});
