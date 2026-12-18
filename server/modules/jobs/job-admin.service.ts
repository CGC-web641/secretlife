import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { parseInput } from "@/server/lib/validation";
import { RunJobInput, type JobOverviewDto, type JobRunDto, type JobRunResultDto } from "@/shared/schemas/jobs";
import { JOB_SCHEDULES } from "./domain/schedule";
import type { JobRunner } from "./job-runner";
import type { JobRunRecord, JobRunStore, JobsGuard } from "./ports";

export interface JobAdminDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly audit: AuditLog;
  readonly guard: JobsGuard;
  readonly runs: JobRunStore;
  readonly runner: JobRunner;
}

const toDto = (run: JobRunRecord): JobRunDto => ({
  status: run.status, startedAt: run.startedAt.toISOString(), finishedAt: run.finishedAt?.toISOString() ?? null, stats: run.stats, error: run.error,
});

/** The owner's jobs page (`/admin/settings/jobs`): each job's schedule and last run, and "Run now". */
export class JobAdminService {
  constructor(private readonly d: JobAdminDeps) {}

  /**
   * Every job with its schedule (UTC cron and Colombo time) and its newest run. Owner only.
   * @throws UnauthorizedError, ForbiddenError.
   */
  async overview(rc: RequestContext): Promise<JobOverviewDto[]> {
    await this.d.guard.requireRole(rc, "owner");
    const latest = new Map((await this.d.runs.latestPerJob(this.d.db)).map((run) => [run.job, run]));
    return JOB_SCHEDULES.map((s) => {
      const run = latest.get(s.job);
      return { job: s.job, description: s.description, cron: s.cron, schedule: s.colombo, lastRun: run ? toDto(run) : null };
    });
  }

  /**
   * Runs a job now, as the system, after recording who asked (audited before the run, so a run that
   * fails is still traceable). Owner only.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (unknown job).
   */
  async runNow(rc: RequestContext, raw: unknown): Promise<JobRunResultDto> {
    const admin = await this.d.guard.requireRole(rc, "owner");
    const { job } = parseInput(RunJobInput, raw);
    await this.d.tx.run((tx) => this.d.audit.record(tx, rc, { action: "job.run_requested", entityType: "job", entityId: job, details: { by: admin.id } }));
    return this.d.runner.runJob(job);
  }
}
