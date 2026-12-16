import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError } from "@/server/lib/errors";
import { HOUR_MS } from "@/server/lib/time";
import type { ProofOrders, ProofRepository, ReminderCandidate } from "./ports";

export interface ProofReminderDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly proofs: ProofRepository;
  readonly orders: ProofOrders;
}

/** A proof waits this long for a decision before the first reminder, and between reminders. */
export const REMINDER_GAP_MS = 48 * HOUR_MS;
export const MAX_REMINDERS = 2;

/**
 * Proof reminders (prompt 12): a customer who hasn't decided on the latest proof 48 hours after it
 * was sent gets a reminder, and a second one 48 hours later; never a third. A decided, superseded
 * or expired proof, or an order no longer waiting on the customer, gets none.
 */
export class ProofReminderService {
  constructor(private readonly d: ProofReminderDeps) {}

  /**
   * Queues `proof.reminder` for up to `limit` due proofs, each counted on the proof and recorded on the
   * order's timeline in the same transaction. Idempotent. System actor only.
   * @throws ForbiddenError for any other actor.
   */
  async queueDue(rc: RequestContext, options: { readonly limit: number }): Promise<{ readonly queued: number; readonly skipped: number; readonly more: boolean }> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const now = this.d.clock.now();
    const before = new Date(now.getTime() - REMINDER_GAP_MS);
    const due = await this.d.proofs.dueForReminder(this.d.db, { now, sentBefore: before, remindedBefore: before, maxReminders: MAX_REMINDERS, limit: options.limit });
    let queued = 0;
    for (const proof of due) if (await this.remind(rc, proof)) queued += 1;
    return { queued, skipped: due.length - queued, more: due.length >= options.limit };
  }

  private async remind(rc: RequestContext, proof: ReminderCandidate): Promise<boolean> {
    const order = await this.d.orders.find(this.d.db, proof.orderId);
    if (order?.stage !== "proof_sent") return false;
    return this.d.tx.run(async (tx) => {
      if (!(await this.d.proofs.markReminded(tx, proof.id, { expected: proof.remindersSent, now: this.d.clock.now() }))) return false;
      const reminder = proof.remindersSent + 1;
      await this.d.orders.record(tx, rc, {
        order, event: "proof.reminder_queued", data: { proofId: proof.id, reminder }, audit: { proofId: proof.id, reminder },
        messages: [{ type: "proof.reminder", payload: { orderId: order.id, number: order.number, proofId: proof.id }, dedupeKey: `proof.reminder:${proof.id}:${reminder}` }],
      });
      return true;
    });
  }
}
