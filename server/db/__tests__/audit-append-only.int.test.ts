import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SeededRandom } from "@/server/adapters/random";
import { auditLog } from "@/server/db/schema";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const NOW = new Date("2026-12-10T00:00:00Z");

describe("audit_log is append-only", () => {
  let testDb: TestDb;
  const random = new SeededRandom(11);

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  beforeEach(async () => {
    await testDb.reset();
    await testDb.db.insert(auditLog).values({
      id: random.uuid(),
      occurredAt: NOW,
      actorType: "admin",
      actorId: random.uuid(),
      action: "order.stage_changed",
      entityType: "order",
      entityId: random.uuid(),
      requestId: "req-1",
      userAgent: "Mozilla/5.0",
    });
  });

  afterAll(async () => {
    await testDb.close();
  });

  const blocked = { cause: { message: expect.stringContaining("audit_log is append-only") as unknown } };

  it("accepts inserts, including the user agent", async () => {
    const [row] = await testDb.db.select().from(auditLog);
    expect(row?.userAgent).toBe("Mozilla/5.0");
  });

  it("rejects updates", async () => {
    await expect(testDb.db.update(auditLog).set({ action: "order.tampered" })).rejects.toMatchObject(blocked);
  });

  it("rejects deletes", async () => {
    await expect(testDb.db.delete(auditLog)).rejects.toMatchObject(blocked);
  });
});
