import "server-only";
import type { JobStats } from "@/shared/schemas/jobs";
import { addCounts, drain } from "../domain/budget";
import type { Job, JobContext, JobServices } from "../ports";

export const EXPIRY_BATCH = 100;

/**
 * Hourly: unpaid card orders past 24 hours and bank orders past 72 hours become expired (payments
 * module); bank customers get an email. COD no longer exists (ADR 0015), so nothing else expires.
 */
export class ExpireOrdersJob implements Job {
  readonly name = "expire-orders";
  constructor(private readonly s: Pick<JobServices, "expiry">) {}

  async run(ctx: JobContext): Promise<JobStats> {
    const stats: Record<string, number | boolean> = { expired: 0, card: 0, bank: 0 };
    const { batches, partial } = await drain(ctx.budget, async () => {
      const { more, ...counts } = await this.s.expiry.expireDue(ctx.rc, { limit: EXPIRY_BATCH });
      addCounts(stats, counts);
      return more;
    });
    return { ...stats, batches, partial };
  }
}
