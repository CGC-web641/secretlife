import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { MemoryLogger } from "@/server/lib/logger";
import { HealthService } from "@/server/modules/health";
import { createTestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
});

describe("HealthService.check", () => {
  it("reports ok when the database answers", async () => {
    const c = createTestContainer(testDb.db);
    await expect(c.health.check()).resolves.toEqual({
      status: "ok",
      checks: { database: "ok" },
      time: c.ports.clock.now().toISOString(),
    });
  });

  it("reports degraded without leaking the error, and logs it", async () => {
    const log = new MemoryLogger();
    const failing = { ping: () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.5:5432")) };
    const report = await new HealthService(failing, new FakeClock(), log).check();
    expect(report).toMatchObject({ status: "degraded", checks: { database: "unavailable" } });
    expect(JSON.stringify(report)).not.toContain("ECONNREFUSED");
    expect(log.entries.map((entry) => entry.event)).toEqual(["health.database_unavailable"]);
  });
});
