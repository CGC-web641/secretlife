import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { AppError } from "@/server/lib/errors";
import type { Logger } from "@/server/lib/logger";
import { MINUTE_MS } from "@/server/lib/time";
import type { JobName, JobRunResultDto } from "@/shared/schemas/jobs";
import { DEFAULT_BUDGET_MS, TimeBudget } from "./domain/budget";
import { jobsForCron } from "./domain/schedule";
import type { JobRegistry } from "./job-registry";
import type { JobRunStore } from "./ports";

export interface JobRunnerDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly runs: JobRunStore;
  readonly registry: JobRegistry;
  /** Per-job time budget; 20 s by default. */
  readonly budgetMs?: number;
}

/** A running row older than this belongs to a run that died (Workers stop a cron run within 15 minutes). */
export const STALE_RUN_MS = 30 * MINUTE_MS;
const ERROR_MAX = 200;

/** A failure reason safe to store and show: our own messages, never third-party text or personal data. */
function errorSummary(error: unknown): string {
  if (error instanceof AppError) return `${error.name}: ${error.message}`.slice(0, ERROR_MAX);
  return error instanceof Error ? error.name : "Error";
}

/**
 * Runs jobs (prompt 12): takes the job's lock (a running `job_runs` row), runs it with a system actor
 * and a time budget, and records the outcome. A second run while one is going is recorded as
 * `skipped`; a job that throws is recorded as `failed` and doesn't stop the other jobs.
 */
export class JobRunner {
  constructor(private readonly d: JobRunnerDeps) {}

  /** Runs every job scheduled on `cron` (Cloudflare's `event.cron`), one after another. System work. */
  async runForCron(cron: string): Promise<JobRunResultDto[]> {
    const names = jobsForCron(cron);
    if (names.length === 0) this.d.log.warn("jobs.unknown_cron", { cron });
    const results: JobRunResultDto[] = [];
    for (const name of names) results.push(await this.runJob(name));
    return results;
  }

  /**
   * Runs one job now. Callers: the cron path, the HTTP fallback and the owner's "Run now" (after its
   * own authorization). Never throws for a job failure; the result says what happened.
   */
  async runJob(name: JobName): Promise<JobRunResultDto> {
    const job = this.d.registry.get(name);
    const id = this.d.random.uuid();
    const startedAt = this.d.clock.now();
    const rc: RequestContext = { actor: { type: "system", job: name }, requestId: id };
    try {
      const started = await this.d.tx.run((tx) => this.d.runs.begin(tx, { id, job: name, startedAt, staleBefore: new Date(startedAt.getTime() - STALE_RUN_MS) }));
      if (!started) {
        await this.d.runs.recordSkipped(this.d.db, { id, job: name, at: startedAt });
        this.d.log.info("jobs.skipped", { job: name, runId: id });
        return { job: name, status: "skipped", stats: {}, error: null };
      }
    } catch (error) {
      return this.failed(name, id, error, false);
    }
    try {
      const stats = await job.run({ rc, budget: TimeBudget.start(this.d.clock, this.d.budgetMs ?? DEFAULT_BUDGET_MS) });
      await this.d.runs.finish(this.d.db, id, { status: "succeeded", finishedAt: this.d.clock.now(), stats, error: null });
      this.d.log.info("jobs.finished", { job: name, runId: id, stats });
      return { job: name, status: "succeeded", stats, error: null };
    } catch (error) {
      return this.failed(name, id, error, true);
    }
  }

  private async failed(name: JobName, id: string, error: unknown, recorded: boolean): Promise<JobRunResultDto> {
    const summary = errorSummary(error);
    this.d.log.error("jobs.failed", { job: name, runId: id, error });
    if (recorded) {
      try {
        await this.d.runs.finish(this.d.db, id, { status: "failed", finishedAt: this.d.clock.now(), stats: {}, error: summary });
      } catch (finishError) {
        // The row stays running until it's stale; the next run marks it failed.
        this.d.log.error("jobs.record_failed", { job: name, runId: id, error: finishError });
      }
    }
    return { job: name, status: "failed", stats: {}, error: summary };
  }
}
