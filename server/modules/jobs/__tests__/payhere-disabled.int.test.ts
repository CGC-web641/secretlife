import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { JOB_NAMES } from "@/shared/schemas/jobs";
import { createFactories } from "@/tests/setup/factories";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// PAYHERE_MODE=disabled (no PayHere account yet): there are no PayHere merchant settings, and every
// scheduled job, including the payment expiry and reconciliation jobs, must still run cleanly.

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
  c = createTestContainer(testDb.db, { payhereConfig: null, cardPaymentsEnabled: false });
});

describe("scheduled jobs with PayHere disabled", () => {
  it.each(JOB_NAMES)("%s succeeds without PayHere settings", async (name) => {
    expect(await c.jobs.runner.runJob(name)).toMatchObject({ status: "succeeded" });
  });

  it("expires an unpaid bank-transfer order as usual", async () => {
    const f = createFactories({ db: testDb.db, random: c.ports.random, clock: c.ports.clock });
    await f.makeOrder({ method: "bank", stage: "awaiting_payment", paymentStatus: "pending", expiresAt: new Date(c.ports.clock.now().getTime() - 1) });
    expect(await c.jobs.runner.runJob("expire-orders")).toMatchObject({ status: "succeeded", stats: { expired: 1 } });
  });
});
