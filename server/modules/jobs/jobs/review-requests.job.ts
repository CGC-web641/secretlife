import "server-only";
import type { JobStats } from "@/shared/schemas/jobs";
import { drain } from "../domain/budget";
import type { Job, JobContext, JobServices } from "../ports";

export const REVIEW_BATCH = 50;

/** Daily at 10:30 Colombo: one review request per order 5 days after shipping, if a review link is set. */
export class ReviewRequestsJob implements Job {
  readonly name = "review-requests";
  constructor(private readonly s: Pick<JobServices, "followUp">) {}

  async run(ctx: JobContext): Promise<JobStats> {
    let queued = 0;
    let enabled = true;
    const { partial } = await drain(ctx.budget, async () => {
      const r = await this.s.followUp.queueReviewRequests(ctx.rc, { limit: REVIEW_BATCH });
      queued += r.queued;
      enabled = r.enabled;
      return r.more;
    });
    return { queued, enabled, partial };
  }
}
