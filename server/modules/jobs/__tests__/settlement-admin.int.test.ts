import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, jobRuns, outbox } from "@/server/db/schema";
import { ForbiddenError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { DAY_MS } from "@/server/lib/time";
import { createPaymentsHarness, type PaymentsHarness } from "@/server/modules/payments/__tests__/payments-harness";
import { JOB_NAMES } from "@/shared/schemas/jobs";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 12: the weekly settlement summary, and the owner's jobs page (overview, Run now).

let testDb: TestDb;
let h: PaymentsHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createPaymentsHarness(testDb.db);
});

describe("settlement-check", () => {
  it("emails the owner last week's card payments (PayHere ids and amounts only)", async () => {
    const { attempt } = await h.paidCardOrder();
    // Paid 8 days ago: outside the week.
    const eightDaysAgo = new Date(h.c.ports.clock.now().getTime() - 8 * DAY_MS);
    await h.f.makePaymentAttempt({ order: await h.order({ paymentStatus: "paid", stage: "new" }), status: "success", payherePaymentId: "320000000001", updatedAt: eightDaysAgo });
    expect(await h.c.jobs.runner.runJob("settlement-check")).toMatchObject({ stats: { payments: 1, totalCents: attempt.amountCents, queued: true } });
    const [row] = await testDb.db.select().from(outbox).where(eq(outbox.type, "alert.settlement_summary"));
    expect(row?.payload).toMatchObject({ payments: 1, truncated: false, lines: [{ payhereOrderId: attempt.payhereOrderId, amountCents: attempt.amountCents }] });
    h.c.ports.email.sent.length = 0;
    await h.c.jobs.runner.runJob("outbox");
    const mail = h.c.ports.email.sent.find((m) => m.subject.startsWith("[Secret Life] Weekly card payments"));
    expect(mail).toMatchObject({ to: "alerts@secretlife.test" });
    expect(mail?.text).toContain(attempt.payhereOrderId);
  });

  it("queues one summary per week even if run twice", async () => {
    await h.c.jobs.runner.runJob("settlement-check");
    await h.c.jobs.runner.runJob("settlement-check");
    expect(await testDb.db.select().from(outbox).where(eq(outbox.type, "alert.settlement_summary"))).toHaveLength(1);
  });

  it("refuses anyone but the system", async () => {
    await expect(h.c.payments.settlement.queueWeeklySummary(h.owner)).rejects.toThrow(ForbiddenError);
  });
});

describe("the owner's jobs page", () => {
  it("lists every job with its Colombo schedule and last run", async () => {
    await h.c.jobs.runner.runJob("deadline-alerts");
    const jobs = await h.c.jobs.admin.overview(h.owner);
    expect(jobs.map((j) => j.job)).toEqual(expect.arrayContaining([...JOB_NAMES]));
    expect(jobs.find((j) => j.job === "reconcile-payments")).toMatchObject({ cron: "30 20 * * *", schedule: "Daily at 02:00", lastRun: null });
    expect(jobs.find((j) => j.job === "deadline-alerts")?.lastRun).toMatchObject({ status: "succeeded", stats: { orders: 0, queued: false }, error: null });
  });

  it("runs a job now for the owner, audited with who asked", async () => {
    expect(await h.c.jobs.admin.runNow(h.owner, { job: "deadline-alerts" })).toMatchObject({ job: "deadline-alerts", status: "succeeded" });
    const [audit] = await testDb.db.select().from(auditLog).where(eq(auditLog.action, "job.run_requested"));
    expect(audit).toMatchObject({ actorType: "admin", entityType: "job", entityId: "deadline-alerts" });
    expect(await testDb.db.select().from(jobRuns)).toHaveLength(1);
  });

  it("refuses an unknown job name", async () => {
    await expect(h.c.jobs.admin.runNow(h.owner, { job: "drop-tables" })).rejects.toThrow(ValidationError);
  });

  it.each([["designer", ForbiddenError], ["anonymous", UnauthorizedError]] as const)("refuses the %s", async (who, error) => {
    const rc = who === "designer" ? h.designer : h.anonymous;
    await expect(h.c.jobs.admin.overview(rc)).rejects.toThrow(error);
    await expect(h.c.jobs.admin.runNow(rc, { job: "outbox" })).rejects.toThrow(error);
    expect(await testDb.db.select().from(jobRuns)).toHaveLength(0);
  });
});
