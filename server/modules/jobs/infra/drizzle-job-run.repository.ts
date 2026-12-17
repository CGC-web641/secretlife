import "server-only";
import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { cspReports, jobRuns, rateLimits, securityCounters } from "@/server/db/schema";
import type { JobStats } from "@/shared/schemas/jobs";
import type { JobRunRecord, JobRunStore, SystemDataRetention } from "../ports";

/** `job_runs`. The partial unique index `job_runs_one_running_uq` makes the running row a lock. */
export class DrizzleJobRunRepository implements JobRunStore {
  async begin(tx: Tx, run: Parameters<JobRunStore["begin"]>[1]): Promise<boolean> {
    await tx
      .update(jobRuns)
      .set({ status: "failed", finishedAt: run.startedAt, error: "Abandoned: the run stopped without finishing" })
      .where(and(eq(jobRuns.job, run.job), eq(jobRuns.status, "running"), lt(jobRuns.startedAt, run.staleBefore)));
    const rows = await tx
      .insert(jobRuns)
      .values({ id: run.id, job: run.job, startedAt: run.startedAt, status: "running", stats: {} })
      .onConflictDoNothing()
      .returning({ id: jobRuns.id });
    return rows.length > 0;
  }

  async recordSkipped(db: DbOrTx, run: { readonly id: string; readonly job: string; readonly at: Date }): Promise<void> {
    await db.insert(jobRuns).values({ id: run.id, job: run.job, startedAt: run.at, finishedAt: run.at, status: "skipped", stats: {} });
  }

  async finish(db: DbOrTx, id: string, result: Parameters<JobRunStore["finish"]>[2]): Promise<void> {
    await db.update(jobRuns).set({ status: result.status, finishedAt: result.finishedAt, stats: { ...result.stats }, error: result.error }).where(eq(jobRuns.id, id));
  }

  async latestPerJob(db: DbOrTx): Promise<JobRunRecord[]> {
    const rows = await db
      .selectDistinctOn([jobRuns.job])
      .from(jobRuns)
      .orderBy(asc(jobRuns.job), desc(jobRuns.startedAt), desc(jobRuns.id));
    return rows.map((row) => ({ ...row, stats: row.stats as JobStats }));
  }
}

/** Rate-limit counters and CSP reports: tables no module owns, cleared by the retention job. */
export class DrizzleSystemRetention implements SystemDataRetention {
  async deleteRateLimitsBefore(db: DbOrTx, cutoff: Date, limit: number): Promise<number> {
    const victims = db.select({ key: rateLimits.key, windowStart: rateLimits.windowStart }).from(rateLimits).where(lt(rateLimits.windowStart, cutoff)).limit(limit);
    const rows = await db
      .delete(rateLimits)
      .where(sql`(${rateLimits.key}, ${rateLimits.windowStart}) in (${victims})`)
      .returning({ key: rateLimits.key });
    return rows.length;
  }

  async deleteCspReportsBefore(db: DbOrTx, cutoff: Date, limit: number): Promise<number> {
    const victims = db.select({ id: cspReports.id }).from(cspReports).where(lt(cspReports.lastSeen, cutoff)).limit(limit);
    const rows = await db.delete(cspReports).where(inArray(cspReports.id, victims)).returning({ id: cspReports.id });
    return rows.length;
  }

  async deleteSecurityCountersBefore(db: DbOrTx, cutoff: Date, limit: number): Promise<number> {
    const victims = db
      .select({ event: securityCounters.event, windowStart: securityCounters.windowStart })
      .from(securityCounters)
      .where(lt(securityCounters.windowStart, cutoff))
      .limit(limit);
    const rows = await db
      .delete(securityCounters)
      .where(sql`(${securityCounters.event}, ${securityCounters.windowStart}) in (${victims})`)
      .returning({ event: securityCounters.event });
    return rows.length;
  }
}
