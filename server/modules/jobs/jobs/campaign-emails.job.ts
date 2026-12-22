import "server-only";
import type { JobStats } from "@/shared/schemas/jobs";
import type { Job, JobContext, JobServices } from "../ports";

/** Every 5 minutes: one batch of campaign emails (marketing module), within the owner's daily limit. */
export class CampaignEmailsJob implements Job {
  readonly name = "campaign-emails";
  constructor(private readonly s: Pick<JobServices, "campaigns">) {}

  async run(_ctx: JobContext): Promise<JobStats> {
    return { ...(await this.s.campaigns.sendDue()) };
  }
}
