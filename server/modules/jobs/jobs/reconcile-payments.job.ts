import "server-only";
import { z } from "zod";
import type { AttemptCursor } from "@/server/modules/payments";
import type { JobStats } from "@/shared/schemas/jobs";
import { addCounts, drain } from "../domain/budget";
import type { Job, JobContext, JobServices } from "../ports";

export const RECONCILE_BATCH = 25;
export const RETRIEVAL_CHECK_BATCH = 25;
const RetrievalCheck = z.object({ attemptId: z.uuid() });

/**
 * Daily at 02:00 Colombo (payment guide §8.1):
 * 1. attempts still pending 30 minutes to 7 days after they started are looked up with PayHere's
 *    Retrieval API and whatever it recorded is applied (missed notifies, T20);
 * 2. every notified success is double-checked once (`payment.retrieval_check` outbox rows); a
 *    PayHere outage leaves the row to be retried with backoff.
 */
export class ReconcilePaymentsJob implements Job {
  readonly name = "reconcile-payments";
  constructor(private readonly s: Pick<JobServices, "reconciliation" | "retrieval" | "jobMessages">) {}

  async run(ctx: JobContext): Promise<JobStats> {
    const stats: Record<string, number | boolean> = { checked: 0, applied: 0, mismatched: 0, notFound: 0, unchanged: 0, skipped: 0, errors: 0 };
    let after: AttemptCursor | null = null;
    const sweep = await drain(ctx.budget, async () => {
      const batch = await this.s.reconciliation.reconcilePending(ctx.rc, { limit: RECONCILE_BATCH, after });
      addCounts(stats, batch.stats);
      after = batch.next;
      return after !== null;
    });
    const checks = { checksDone: 0, checksRetrying: 0, checksDead: 0 };
    const recheck = await drain(ctx.budget, async () => {
      const r = await this.s.jobMessages.drain("payment.retrieval_check", async (payload) => {
        await this.s.retrieval.confirmWithRetrieval(ctx.rc, RetrievalCheck.parse(payload).attemptId);
      }, { limit: RETRIEVAL_CHECK_BATCH });
      addCounts(checks, { checksDone: r.done, checksRetrying: r.retrying, checksDead: r.dead });
      return r.done + r.retrying + r.dead >= RETRIEVAL_CHECK_BATCH;
    });
    return { ...stats, ...checks, partial: sweep.partial || recheck.partial };
  }
}
