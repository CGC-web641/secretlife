import "server-only";
import type { JobStats } from "@/shared/schemas/jobs";
import { addCounts, drain } from "../domain/budget";
import type { Job, JobContext, JobServices } from "../ports";

export const REMINDER_BATCH = 50;

/** Daily at 09:30 Colombo: reminders for proofs undecided after 48 and 96 hours (proofs module). */
export class ProofRemindersJob implements Job {
  readonly name = "proof-reminders";
  constructor(private readonly s: Pick<JobServices, "reminders">) {}

  async run(ctx: JobContext): Promise<JobStats> {
    const stats: Record<string, number | boolean> = { queued: 0, skipped: 0 };
    const { partial } = await drain(ctx.budget, async () => {
      const { more, ...counts } = await this.s.reminders.queueDue(ctx.rc, { limit: REMINDER_BATCH });
      addCounts(stats, counts);
      return more;
    });
    return { ...stats, partial };
  }
}
