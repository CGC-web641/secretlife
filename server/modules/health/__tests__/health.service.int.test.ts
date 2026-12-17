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

describe("HealthService.deepCheck", () => {
  it("checks the database and storage, writing the R2 sentinel the first time", async () => {
    const c = createTestContainer(testDb.db);
    await expect(c.health.deepCheck()).resolves.toEqual({ status: "ok", checks: { database: "ok", storage: "ok" }, time: c.ports.clock.now().toISOString() });
    expect([...c.ports.storage.objects.keys()].some((k) => k.includes("test/health/sentinel.txt"))).toBe(true);
    await expect(c.health.deepCheck()).resolves.toMatchObject({ status: "ok" });
  });

  it("reports storage as unavailable without the error, and logs it", async () => {
    const log = new MemoryLogger();
    const db = { ping: () => Promise.resolve() };
    const storage = { ping: () => Promise.reject(new Error("R2 403 SignatureDoesNotMatch key=abc")) };
    const report = await new HealthService(db, new FakeClock(), log, storage).deepCheck();
    expect(report).toMatchObject({ status: "degraded", checks: { database: "ok", storage: "unavailable" } });
    expect(JSON.stringify(report)).not.toContain("SignatureDoesNotMatch");
    expect(log.entries.map((entry) => entry.event)).toEqual(["health.storage_unavailable"]);
  });

  it("counts storage as unavailable when no probe is wired", async () => {
    const report = await new HealthService({ ping: () => Promise.resolve() }, new FakeClock(), new MemoryLogger()).deepCheck();
    expect(report.checks.storage).toBe("unavailable");
  });
});
