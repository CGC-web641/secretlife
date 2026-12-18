import "server-only";
import type { JobStats } from "@/shared/schemas/jobs";
import { addCounts, drain } from "../domain/budget";
import type { Job, JobContext, JobServices } from "../ports";

export const OUTBOX_BATCH = 50;

/** Every 5 minutes: delivers due outbox emails (notifications module), 50 at a time. */
export class OutboxJob implements Job {
  readonly name = "outbox";
  constructor(private readonly s: Pick<JobServices, "outbox">) {}

  async run(ctx: JobContext): Promise<JobStats> {
    const stats: Record<string, number | boolean> = { sent: 0, skipped: 0, postponed: 0, retrying: 0, dead: 0 };
    const { batches, partial } = await drain(ctx.budget, async () => {
      const result = await this.s.outbox.process({ limit: OUTBOX_BATCH });
      addCounts(stats, result);
      return Object.values(result).reduce((sum, n) => sum + n, 0) >= OUTBOX_BATCH;
    });
    return { ...stats, batches, partial };
  }
}
