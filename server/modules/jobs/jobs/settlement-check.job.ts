import "server-only";
import type { JobStats } from "@/shared/schemas/jobs";
import type { Job, JobContext, JobServices } from "../ports";

/**
 * Weekly (Monday 03:30 Colombo). TODO(payhere-docs): no settlement report API is documented, so this
 * emails the owner last week's recorded card payments to compare with PayHere by hand.
 */
export class SettlementCheckJob implements Job {
  readonly name = "settlement-check";
  constructor(private readonly s: Pick<JobServices, "settlement">) {}

  async run(ctx: JobContext): Promise<JobStats> {
    const { payments, totalCents, queued } = await this.s.settlement.queueWeeklySummary(ctx.rc);
    return { payments, totalCents, queued };
  }
}
