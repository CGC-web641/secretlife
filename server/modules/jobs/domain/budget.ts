import "server-only";
import type { Clock } from "@/server/adapters/clock";
import { SECOND_MS } from "@/server/lib/time";
import type { JobStatValue } from "@/shared/schemas/jobs";

/** How long one job may keep starting new batches (Workers cron invocations get more; this leaves room). */
export const DEFAULT_BUDGET_MS = 20 * SECOND_MS;
/** A guard against a step that always reports more work: no run does more batches than this. */
export const MAX_BATCHES = 200;

/** A deadline measured on the injected clock. A job checks it between batches, never mid-batch. */
export class TimeBudget {
  private constructor(
    private readonly clock: Clock,
    private readonly deadline: number,
  ) {}

  static start(clock: Clock, ms: number): TimeBudget {
    return new TimeBudget(clock, clock.now().getTime() + ms);
  }

  isSpent(): boolean {
    return this.clock.now().getTime() >= this.deadline;
  }
}

export interface DrainOutcome {
  readonly batches: number;
  /** True when the budget (or the batch cap) ran out with work left; the next run continues. */
  readonly partial: boolean;
}

/**
 * Runs `step` until it reports no more work or the budget is spent. `step` returns true when its
 * batch was full (there may be more).
 */
export async function drain(budget: TimeBudget, step: () => Promise<boolean>): Promise<DrainOutcome> {
  for (let batches = 0; batches < MAX_BATCHES; ) {
    if (budget.isSpent()) return { batches, partial: true };
    batches += 1;
    if (!(await step())) return { batches, partial: false };
  }
  return { batches: MAX_BATCHES, partial: true };
}

/** Adds the numeric fields of `more` into `into` (stats accumulated over batches). */
export function addCounts(into: Record<string, JobStatValue>, more: object): void {
  for (const [key, value] of Object.entries(more)) {
    if (typeof value !== "number") continue;
    const current = into[key];
    into[key] = (typeof current === "number" ? current : 0) + value;
  }
}
