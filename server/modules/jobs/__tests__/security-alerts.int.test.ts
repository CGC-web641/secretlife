import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { outbox } from "@/server/db/schema";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 17 step 5: the security-alerts job on the 5-minute cron.

let testDb: TestDb;
let c: TestContainer;
const system = testRequestContext({ type: "system", job: "test" });

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: "2026-12-17T10:03:00.000Z" });
});

describe("security-alerts job", () => {
  it("runs on the 5-minute cron after the outbox and reports what it found", async () => {
    const results = await c.jobs.runner.runForCron("*/5 * * * *");
    expect(results.map((r) => r.job)).toEqual(["outbox", "security-alerts", "campaign-emails"]);
    expect(results[1]).toMatchObject({ status: "succeeded", stats: { flood: false, otpSpike: false } });
  });

  it("queues the flood alert when more than 1,000 requests were rate limited in 10 minutes", async () => {
    await c.security.counters.flush(system, { rate_limited: 1001 });
    expect(await c.jobs.runner.runJob("security-alerts")).toMatchObject({ stats: { flood: true } });
    expect(await testDb.db.select().from(outbox).where(eq(outbox.type, "security.flood"))).toHaveLength(1);
  });
});
