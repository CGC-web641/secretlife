import "server-only";
import { z } from "zod";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import { DAY_MS } from "@/server/lib/time";
import type { JobStats } from "@/shared/schemas/jobs";
import { drain, type DrainOutcome } from "../domain/budget";
import type { Job, JobContext, JobServices, SystemDataRetention } from "../ports";

export const PURGE_BATCH = 200;
export const ADDRESS_BATCH = 200;
export const SYSTEM_ROWS_BATCH = 1000;
export const RATE_LIMIT_KEEP_MS = 2 * DAY_MS;
export const CSP_REPORT_KEEP_MS = 90 * DAY_MS;
/** The Overview shows 24 hours; a month is kept to compare floods. */
export const SECURITY_COUNTER_KEEP_MS = 30 * DAY_MS;
const CustomerDeleted = z.object({ customerId: z.uuid() });

export interface RetentionJobDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly system: SystemDataRetention;
  readonly services: Pick<JobServices, "uploads" | "addresses" | "jobMessages" | "newsletter">;
}

/**
 * Daily at 02:30 Colombo, the retention schedule (compliance rules §1, security guide §11):
 * deleted customers' files are scheduled; files past `delete_after` are deleted (photos 90 days after
 * shipping, unfinished uploads after 24 hours); addresses on orders shipped over 2 years ago are
 * anonymised; rate-limit counters older than 2 days, CSP reports older than 90 days and security counters
 * older than 30 days are removed, and newsletter sign-ups not confirmed within 7 days.
 */
export class RetentionJob implements Job {
  readonly name = "retention";
  constructor(private readonly d: RetentionJobDeps) {}

  async run(ctx: JobContext): Promise<JobStats> {
    const s = this.d.services;
    const stats = { customersForgotten: 0, filesPurged: 0, addressesAnonymised: 0, newsletterRequests: 0, rateLimitRows: 0, cspReports: 0, securityCounters: 0 };
    const outcomes: DrainOutcome[] = [];
    const step = async (work: () => Promise<boolean>): Promise<void> => void outcomes.push(await drain(ctx.budget, work));
    await step(async () => {
      const r = await s.jobMessages.drain("customer.deleted", async (p) => void (await s.uploads.scheduleCustomerFiles(ctx.rc, CustomerDeleted.parse(p).customerId)), { limit: PURGE_BATCH });
      stats.customersForgotten += r.done;
      return r.done + r.retrying + r.dead >= PURGE_BATCH;
    });
    await step(async () => {
      const { purged } = await s.uploads.purgeDue(ctx.rc, PURGE_BATCH);
      stats.filesPurged += purged;
      return purged >= PURGE_BATCH;
    });
    await step(async () => {
      const { anonymised, more } = await s.addresses.anonymiseOldAddresses(ctx.rc, { limit: ADDRESS_BATCH });
      stats.addressesAnonymised += anonymised;
      return more;
    });
    await step(async () => {
      const n = await s.newsletter.purgeUnconfirmed(SYSTEM_ROWS_BATCH);
      stats.newsletterRequests += n;
      return n >= SYSTEM_ROWS_BATCH;
    });
    await this.systemRows(stats, step);
    return { ...stats, partial: outcomes.some((o) => o.partial) };
  }

  private async systemRows(stats: { rateLimitRows: number; cspReports: number; securityCounters: number }, step: (work: () => Promise<boolean>) => Promise<void>): Promise<void> {
    const now = this.d.clock.now().getTime();
    await step(async () => {
      const n = await this.d.system.deleteRateLimitsBefore(this.d.db, new Date(now - RATE_LIMIT_KEEP_MS), SYSTEM_ROWS_BATCH);
      stats.rateLimitRows += n;
      return n >= SYSTEM_ROWS_BATCH;
    });
    await step(async () => {
      const n = await this.d.system.deleteCspReportsBefore(this.d.db, new Date(now - CSP_REPORT_KEEP_MS), SYSTEM_ROWS_BATCH);
      stats.cspReports += n;
      return n >= SYSTEM_ROWS_BATCH;
    });
    await step(async () => {
      const n = await this.d.system.deleteSecurityCountersBefore(this.d.db, new Date(now - SECURITY_COUNTER_KEEP_MS), SYSTEM_ROWS_BATCH);
      stats.securityCounters += n;
      return n >= SYSTEM_ROWS_BATCH;
    });
  }
}
