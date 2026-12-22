import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { CampaignDeliveryService, NewsletterService } from "@/server/modules/marketing";
import type { JobMessageProcessor, OutboxProcessor } from "@/server/modules/notifications";
import type { OrderFollowUpService, OrderRetentionService } from "@/server/modules/orders";
import type { PaymentExpiryService, ReconciliationService, RetrievalService, SettlementService } from "@/server/modules/payments";
import type { ProofReminderService } from "@/server/modules/proofs";
import type { SecurityAlertService } from "@/server/modules/security";
import type { UploadLifecycleService } from "@/server/modules/uploads";
import type { JobName, JobRunStatus, JobStats } from "@/shared/schemas/jobs";
import type { TimeBudget } from "./domain/budget";

// Ports of the jobs module. A job holds no business rules: it calls other modules' services
// (narrowed below to the methods it uses) in batches, within a time budget.

export interface JobContext {
  /** System actor `{ type: "system", job }`. */
  readonly rc: RequestContext;
  readonly budget: TimeBudget;
}

/** One scheduled job (strategy). The registry holds one instance per name. */
export interface Job {
  readonly name: JobName;
  run(ctx: JobContext): Promise<JobStats>;
}

export interface JobRunRecord {
  readonly id: string;
  readonly job: string;
  readonly status: JobRunStatus;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
  readonly stats: JobStats;
  readonly error: string | null;
}

/** The `job_runs` table: a running row is the job's lock (one per job, partial unique index). */
export interface JobRunStore {
  /**
   * Marks running rows of `job` started before `staleBefore` as failed (a crashed run), then inserts a
   * running row. False when another run holds the lock.
   */
  begin(tx: Tx, run: { readonly id: string; readonly job: string; readonly startedAt: Date; readonly staleBefore: Date }): Promise<boolean>;
  /** A finished row for a run that found the lock taken. */
  recordSkipped(db: DbOrTx, run: { readonly id: string; readonly job: string; readonly at: Date }): Promise<void>;
  finish(db: DbOrTx, id: string, result: { readonly status: "succeeded" | "failed"; readonly finishedAt: Date; readonly stats: JobStats; readonly error: string | null }): Promise<void>;
  /** The newest row of each job. */
  latestPerJob(db: DbOrTx): Promise<JobRunRecord[]>;
}

/** Cross-cutting system tables no module owns: rate-limit counters and CSP reports. */
export interface SystemDataRetention {
  /** Deletes up to `limit` rate-limit windows that started before `cutoff`; returns how many. */
  deleteRateLimitsBefore(db: DbOrTx, cutoff: Date, limit: number): Promise<number>;
  /** Deletes up to `limit` CSP report rows last seen before `cutoff`; returns how many. */
  deleteCspReportsBefore(db: DbOrTx, cutoff: Date, limit: number): Promise<number>;
  /** Deletes up to `limit` security counter windows that started before `cutoff`; returns how many. */
  deleteSecurityCountersBefore(db: DbOrTx, cutoff: Date, limit: number): Promise<number>;
}

/** The module services the jobs call. Wired lazily by the composition root. */
export interface JobServices {
  readonly outbox: Pick<OutboxProcessor, "process">;
  readonly jobMessages: Pick<JobMessageProcessor, "drain">;
  readonly expiry: Pick<PaymentExpiryService, "expireDue">;
  readonly reconciliation: Pick<ReconciliationService, "reconcilePending">;
  readonly retrieval: Pick<RetrievalService, "confirmWithRetrieval">;
  readonly settlement: Pick<SettlementService, "queueWeeklySummary">;
  readonly uploads: Pick<UploadLifecycleService, "purgeDue" | "scheduleCustomerFiles">;
  readonly addresses: Pick<OrderRetentionService, "anonymiseOldAddresses">;
  readonly followUp: Pick<OrderFollowUpService, "queueReviewRequests" | "queueDeadlineDigest">;
  readonly reminders: Pick<ProofReminderService, "queueDue">;
  readonly securityAlerts: Pick<SecurityAlertService, "check">;
  readonly campaigns: Pick<CampaignDeliveryService, "sendDue">;
  readonly newsletter: Pick<NewsletterService, "purgeUnconfirmed">;
}

/** Owner check (the auth module's AdminGuard). */
export interface JobsGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<{ readonly id: string }>;
}
