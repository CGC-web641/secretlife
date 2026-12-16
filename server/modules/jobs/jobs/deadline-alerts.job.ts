import "server-only";
import type { JobStats } from "@/shared/schemas/jobs";
import type { Job, JobContext, JobServices } from "../ports";

/** Daily at 08:30 Colombo: one digest of orders whose occasion is ≤ 3 days away and not yet in production. */
export class DeadlineAlertsJob implements Job {
  readonly name = "deadline-alerts";
  constructor(private readonly s: Pick<JobServices, "followUp">) {}

  async run(ctx: JobContext): Promise<JobStats> {
    const { orders, queued } = await this.s.followUp.queueDeadlineDigest(ctx.rc);
    return { orders, queued };
  }
}
