import { afterAll, beforeAll } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { MemoryRateLimiter } from "@/server/adapters/rate-limit/memory";
import { PostgresRateLimiter } from "@/server/adapters/rate-limit/postgres";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { describeRateLimiterContract } from "@/tests/contracts/rate-limiter.contract";

describeRateLimiterContract("memory", async () => {
  const clock = new FakeClock();
  return { clock, limiter: new MemoryRateLimiter(clock) };
});

let testDb: TestDb;
beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});

describeRateLimiterContract("postgres", async () => {
  await testDb.reset();
  const clock = new FakeClock();
  return { clock, limiter: new PostgresRateLimiter(testDb.db, clock) };
});
