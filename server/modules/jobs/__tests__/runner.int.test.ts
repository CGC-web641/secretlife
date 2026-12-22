import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { jobRuns } from "@/server/db/schema";
import { InternalError } from "@/server/lib/errors";
import { MINUTE_MS, SECOND_MS } from "@/server/lib/time";
import { JOB_NAMES, type JobName, type JobStats } from "@/shared/schemas/jobs";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createJobsModule, drain, JobRunner, STALE_RUN_MS, type Job, type JobContext, type JobServices } from "..";

// Prompt 12: the runner (cron → jobs, job_runs rows, failures isolated, lock, time budget).

let testDb: TestDb;
let c: TestContainer;
let calls: JobName[];

/** A job that records its call and returns fixed stats, or does `work`. */
class StubJob implements Job {
  constructor(readonly name: JobName, private readonly work: (ctx: JobContext) => Promise<JobStats> = async () => ({ done: 1 })) {}
  async run(ctx: JobContext): Promise<JobStats> {
    calls.push(this.name);
    return this.work(ctx);
  }
}

function runnerWith(jobs: readonly Job[], budgetMs?: number): JobRunner {
  const deps = { ...c.ports, guard: c.auth.guard, services: {} as JobServices, ...(budgetMs ? { budgetMs } : {}) };
  return createJobsModule(deps, jobs).runner;
}

const allStubs = (): Job[] => JOB_NAMES.map((name) => new StubJob(name));
const runs = () => testDb.db.select().from(jobRuns).orderBy(asc(jobRuns.startedAt), asc(jobRuns.id));

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: "2026-12-10T21:00:00.000Z" });
  calls = [];
});

describe("runForCron", () => {
  it.each([
    ["*/5 * * * *", ["outbox", "security-alerts", "campaign-emails"]],
    ["0 * * * *", ["expire-orders"]],
    ["30 20 * * *", ["reconcile-payments"]],
    ["0 21 * * *", ["retention"]],
    ["0 4 * * *", ["proof-reminders"]],
    ["0 5 * * *", ["review-requests"]],
    ["0 3 * * *", ["deadline-alerts"]],
    ["0 22 * * SUN", ["settlement-check"]],
  ])("runs the jobs scheduled on %s", async (cron, expected) => {
    const results = await runnerWith(allStubs()).runForCron(cron);
    expect(calls).toEqual(expected);
    expect(results.map((r) => r.status)).toEqual(expected.map(() => "succeeded"));
  });

  it("runs nothing for an unknown cron and logs it", async () => {
    expect(await runnerWith(allStubs()).runForCron("1 2 3 4 5")).toEqual([]);
    expect(calls).toEqual([]);
    expect(c.ports.log.entries.some((e) => e.event === "jobs.unknown_cron")).toBe(true);
  });
});

describe("runJob", () => {
  it("writes a job_runs row with the stats, start and finish", async () => {
    const result = await runnerWith([new StubJob("outbox", async () => ({ sent: 3, partial: false }))]).runJob("outbox");
    expect(result).toEqual({ job: "outbox", status: "succeeded", stats: { sent: 3, partial: false }, error: null });
    expect(await runs()).toEqual([expect.objectContaining({ job: "outbox", status: "succeeded", stats: { sent: 3, partial: false }, error: null, startedAt: c.ports.clock.now(), finishedAt: c.ports.clock.now() })]);
  });

  it("records a job that throws as failed, with a safe summary, and keeps running the others", async () => {
    const jobs = [
      new StubJob("outbox", async () => { throw new InternalError("Mail provider down"); }),
      new StubJob("retention", async () => { throw new Error("secret detail with someone@example.com"); }),
      new StubJob("expire-orders"),
    ];
    const runner = runnerWith(jobs);
    expect(await runner.runJob("outbox")).toMatchObject({ status: "failed", error: "InternalError: Mail provider down" });
    expect(await runner.runJob("retention")).toMatchObject({ status: "failed", error: "Error" });
    expect(await runner.runJob("expire-orders")).toMatchObject({ status: "succeeded" });
    const rows = await runs();
    expect(rows.map((r) => `${r.job}:${r.status}`).sort()).toEqual(["expire-orders:succeeded", "outbox:failed", "retention:failed"]);
    expect(rows.every((r) => !String(r.error).includes("@"))).toBe(true);
  });

  it("skips a second run while one is going (the lock), and records it as skipped", async () => {
    let second: Awaited<ReturnType<JobRunner["runJob"]>> | undefined;
    const ref: { runner?: JobRunner } = {};
    const slow = new StubJob("outbox", async () => {
      second = await ref.runner?.runJob("outbox");
      return { sent: 1 };
    });
    const runner = runnerWith([slow]);
    ref.runner = runner;
    expect(await runner.runJob("outbox")).toMatchObject({ status: "succeeded" });
    expect(second).toEqual({ job: "outbox", status: "skipped", stats: {}, error: null });
    expect(calls).toEqual(["outbox"]);
    expect((await runs()).map((r) => r.status).sort()).toEqual(["skipped", "succeeded"]);
  });

  it("lets other jobs run while one job holds its lock", async () => {
    let inner: string | undefined;
    const ref: { runner?: JobRunner } = {};
    const runner = runnerWith([
      new StubJob("outbox", async () => { inner = (await ref.runner?.runJob("retention"))?.status; return {}; }),
      new StubJob("retention"),
    ]);
    ref.runner = runner;
    await runner.runJob("outbox");
    expect(inner).toBe("succeeded");
  });

  it("takes over the lock from a run that died without finishing", async () => {
    const startedAt = new Date(c.ports.clock.now().getTime() - STALE_RUN_MS - MINUTE_MS);
    await testDb.db.insert(jobRuns).values({ id: c.ports.random.uuid(), job: "outbox", startedAt, status: "running", stats: {} });
    expect(await runnerWith([new StubJob("outbox")]).runJob("outbox")).toMatchObject({ status: "succeeded" });
    const rows = await runs();
    expect(rows[0]).toMatchObject({ status: "failed", error: expect.stringContaining("Abandoned") });
    expect(rows[1]).toMatchObject({ status: "succeeded" });
  });

  it("does not take over a recent running row", async () => {
    await testDb.db.insert(jobRuns).values({ id: c.ports.random.uuid(), job: "outbox", startedAt: c.ports.clock.now(), status: "running", stats: {} });
    expect(await runnerWith([new StubJob("outbox")]).runJob("outbox")).toMatchObject({ status: "skipped" });
    expect(calls).toEqual([]);
  });

  it("stops starting batches when the time budget is spent and records partial: true", async () => {
    const batchJob = new StubJob("outbox", async (ctx) => {
      let batches = 0;
      const { partial } = await drain(ctx.budget, async () => {
        batches += 1;
        c.ports.clock.advance(4 * SECOND_MS);
        return true; // always "more work"
      });
      return { batches, partial };
    });
    await runnerWith([batchJob], 10 * SECOND_MS).runJob("outbox");
    const [row] = await testDb.db.select().from(jobRuns).where(eq(jobRuns.job, "outbox"));
    expect(row?.stats).toEqual({ batches: 3, partial: true });
  });

  it("refuses a name that isn't a registered job", async () => {
    await expect(runnerWith([new StubJob("outbox")]).runJob("retention")).rejects.toThrow("No such job.");
  });
});

describe("the real registry", () => {
  it("registers the 9 jobs of the schedule, and each runs to success on an empty shop", async () => {
    const results = await Promise.all(JOB_NAMES.map((name) => c.jobs.runner.runJob(name)));
    expect(results.map((r) => r.status)).toEqual(JOB_NAMES.map(() => "succeeded"));
    const names = results.map((r) => r.job);
    expect(names).toEqual([...JOB_NAMES]);
  });
});
