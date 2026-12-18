import "server-only";
import type { JobStats } from "@/shared/schemas/jobs";
import type { Job, JobContext, JobServices } from "../ports";

/** Every 5 minutes: alerts the owner (at most hourly) on a 429 flood or an OTP-send spike (guide §10.5). */
export class SecurityAlertsJob implements Job {
  readonly name = "security-alerts";
  constructor(private readonly s: Pick<JobServices, "securityAlerts">) {}

  async run(ctx: JobContext): Promise<JobStats> {
    const { flood, otpSpike } = await this.s.securityAlerts.check(ctx.rc);
    return { flood, otpSpike };
  }
}
