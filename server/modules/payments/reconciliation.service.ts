import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError } from "@/server/lib/errors";
import { HOUR_MS, MINUTE_MS } from "@/server/lib/time";
import type { AttemptCursor, AttemptRecord, PaymentOrderStore, PaymentRepository } from "./ports";
import type { RetrievalService } from "./retrieval.service";
import type { PaymentStatus } from "./state";

export interface ReconciliationDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly orders: PaymentOrderStore;
  readonly payments: PaymentRepository;
  readonly retrieval: RetrievalService;
}

/** An attempt younger than this may still be on PayHere's page: leave it to the notify. */
export const RECONCILE_MIN_AGE_MS = 30 * MINUTE_MS;
/** PayHere's record of an older attempt won't change any more. */
export const RECONCILE_MAX_AGE_MS = 7 * 24 * HOUR_MS;

/** Order payment states a missed notify could still change. */
const OPEN: readonly PaymentStatus[] = ["pending", "failed", "cancelled", "expired"];

export interface ReconcileStats {
  readonly checked: number;
  readonly applied: number;
  readonly mismatched: number;
  readonly notFound: number;
  readonly unchanged: number;
  /** Attempts of orders already paid (another attempt): not looked up. */
  readonly skipped: number;
  /** PayHere couldn't be reached for these; nothing changed and the next run retries. */
  readonly errors: number;
}

export interface ReconcileBatch {
  readonly stats: ReconcileStats;
  /** Where the next batch of this run starts, or null when the sweep is done. */
  readonly next: AttemptCursor | null;
}

type Tally = { -readonly [K in keyof ReconcileStats]: number };

/**
 * Reconciliation (payment guide §8.1, T20): attempts still pending 30 minutes to 7 days after they
 * started are looked up with the Retrieval API, and whatever PayHere recorded is applied through
 * `processVerifiedNotify` (source `reconcile`). An outage changes nothing; it's counted and retried.
 */
export class ReconciliationService {
  constructor(private readonly d: ReconciliationDeps) {}

  /**
   * Checks one batch of pending attempts, oldest first, starting after `after`. System actor only.
   * @throws ForbiddenError for any other actor.
   */
  async reconcilePending(rc: RequestContext, options: { readonly limit: number; readonly after: AttemptCursor | null }): Promise<ReconcileBatch> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const now = this.d.clock.now().getTime();
    const window = { from: new Date(now - RECONCILE_MAX_AGE_MS), to: new Date(now - RECONCILE_MIN_AGE_MS), after: options.after, limit: options.limit };
    const attempts = await this.d.payments.pendingAttempts(this.d.db, window);
    const tally: Tally = { checked: 0, applied: 0, mismatched: 0, notFound: 0, unchanged: 0, skipped: 0, errors: 0 };
    for (const attempt of attempts) await this.reconcileOne(rc, attempt, tally);
    const last = attempts.at(-1);
    const next = last && attempts.length >= options.limit ? { createdAt: last.createdAt, id: last.id } : null;
    return { stats: tally, next };
  }

  private async reconcileOne(rc: RequestContext, attempt: AttemptRecord, tally: Tally): Promise<void> {
    const order = await this.d.orders.findById(this.d.db, attempt.orderId);
    if (!order || !OPEN.includes(order.paymentStatus)) {
      tally.skipped += 1;
      return;
    }
    tally.checked += 1;
    try {
      const { outcome } = await this.d.retrieval.confirmWithRetrieval(rc, attempt.id);
      if (outcome === "applied") tally.applied += 1;
      else if (outcome === "mismatch") tally.mismatched += 1;
      else if (outcome === "not_found") tally.notFound += 1;
      else tally.unchanged += 1;
    } catch {
      // The retrieval service already changed nothing; the job's stats carry the count.
      tally.errors += 1;
    }
  }
}
