import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { Logger } from "@/server/lib/logger";
import { DrizzleJobRunRepository, DrizzleSystemRetention } from "./infra/drizzle-job-run.repository";
import { JobAdminService } from "./job-admin.service";
import { JobRegistry } from "./job-registry";
import { JobRunner } from "./job-runner";
import { CampaignEmailsJob } from "./jobs/campaign-emails.job";
import { DeadlineAlertsJob } from "./jobs/deadline-alerts.job";
import { ExpireOrdersJob } from "./jobs/expire-orders.job";
import { OutboxJob } from "./jobs/outbox.job";
import { ProofRemindersJob } from "./jobs/proof-reminders.job";
import { ReconcilePaymentsJob } from "./jobs/reconcile-payments.job";
import { RetentionJob } from "./jobs/retention.job";
import { ReviewRequestsJob } from "./jobs/review-requests.job";
import { SecurityAlertsJob } from "./jobs/security-alerts.job";
import { SettlementCheckJob } from "./jobs/settlement-check.job";
import type { Job, JobServices, JobsGuard } from "./ports";

// Public surface of the jobs module (prompt 12): the runner (cron, HTTP fallback) and the owner's page.
export { DEFAULT_BUDGET_MS, drain, MAX_BATCHES, TimeBudget } from "./domain/budget";
export { distinctCrons, JOB_SCHEDULES, jobsForCron, type JobSchedule } from "./domain/schedule";
export { JobAdminService } from "./job-admin.service";
export { JobRegistry } from "./job-registry";
export { JobRunner, STALE_RUN_MS } from "./job-runner";
export type * from "./ports";

export interface JobsServices {
  readonly runner: JobRunner;
  /** Owner: the jobs page and "Run now". */
  readonly admin: JobAdminService;
}

export interface JobsModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly audit: AuditLog;
  /** From the auth module. */
  readonly guard: JobsGuard;
  /** The other modules' services; resolved when a job runs. */
  readonly services: JobServices;
  /** Per-job time budget (tests shorten it). */
  readonly budgetMs?: number;
}

/** Every job, one instance each. */
export function createJobs(deps: Pick<JobsModuleDeps, "db" | "clock" | "services">): readonly Job[] {
  const s = deps.services;
  return [
    new OutboxJob(s), new ExpireOrdersJob(s), new ReconcilePaymentsJob(s),
    // extendDeps keeps `db` a getter: no connection until the job runs.
    new RetentionJob(extendDeps(deps, { system: new DrizzleSystemRetention() })),
    new DeadlineAlertsJob(s), new ProofRemindersJob(s), new ReviewRequestsJob(s), new SettlementCheckJob(s),
    new SecurityAlertsJob(s), new CampaignEmailsJob(s),
  ];
}

/** Wiring for the composition root. Builds no connection until a job runs. */
export function createJobsModule(deps: JobsModuleDeps, jobs: readonly Job[] = createJobs(deps)): JobsServices {
  const runs = new DrizzleJobRunRepository();
  const runner = new JobRunner(extendDeps(deps, { runs, registry: new JobRegistry(jobs) }));
  return { runner, admin: new JobAdminService(extendDeps(deps, { runs, runner })) };
}
