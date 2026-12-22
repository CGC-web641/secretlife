import { z } from "zod";

// Scheduled jobs (prompt 12): names, the owner's jobs page and "Run now". Client-safe.

export const JOB_NAMES = [
  "outbox", "expire-orders", "reconcile-payments", "retention", "proof-reminders", "review-requests", "deadline-alerts", "settlement-check",
  "security-alerts", "campaign-emails",
] as const;
export type JobName = (typeof JOB_NAMES)[number];

export const JOB_RUN_STATUSES = ["running", "succeeded", "failed", "skipped"] as const;
export type JobRunStatus = (typeof JOB_RUN_STATUSES)[number];

export const RunJobInput = z.strictObject({ job: z.enum(JOB_NAMES) });
export type RunJobInput = z.input<typeof RunJobInput>;

export type JobStatValue = number | boolean | string;
export type JobStats = Readonly<Record<string, JobStatValue>>;

export interface JobRunDto {
  readonly status: JobRunStatus;
  /** ISO timestamps. */
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly stats: JobStats;
  readonly error: string | null;
}

export interface JobOverviewDto {
  readonly job: JobName;
  /** What the job does, in a sentence. */
  readonly description: string;
  /** Cloudflare cron expression (UTC). */
  readonly cron: string;
  /** The same schedule in Colombo time, in words. */
  readonly schedule: string;
  readonly lastRun: JobRunDto | null;
}

export interface JobRunResultDto {
  readonly job: JobName;
  readonly status: Exclude<JobRunStatus, "running">;
  readonly stats: JobStats;
  readonly error: string | null;
}
