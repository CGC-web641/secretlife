import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError } from "@/server/lib/errors";
import type { OutboxMessage } from "@/server/lib/outbox/outbox";
import type { PaymentJournal } from "./journal";
import type { PaymentOrder, PaymentOrderStore, PaymentRepository } from "./ports";
import { PAYMENT_TRANSITIONS } from "./state";

export interface PaymentExpiryDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly orders: PaymentOrderStore;
  readonly payments: PaymentRepository;
  readonly journal: PaymentJournal;
}

export interface ExpiryResult {
  readonly expired: number;
  readonly card: number;
  readonly bank: number;
  /** True when the batch was full: more may be due. */
  readonly more: boolean;
}

/** The customer hears that an unpaid bank order lapsed (card customers can retry from their account). */
function expiredNotice(order: PaymentOrder): OutboxMessage {
  return { type: "order.expired", payload: { orderId: order.id, number: order.number }, dedupeKey: `order.expired:${order.id}` };
}

/**
 * The expiry job's use case (payment guide §8): an unpaid order past its `expires_at` (24 h for
 * card, 72 h for bank transfer) becomes `expired`, with its pending attempts. A late PayHere
 * success or bank verification still pays it (the transitions accept `expired`).
 */
export class PaymentExpiryService {
  constructor(private readonly d: PaymentExpiryDeps) {}

  /**
   * Expires up to `limit` due orders. Bank orders whose customer has sent a slip stay open for staff
   * to verify (the store leaves them out). Idempotent: each change is a conditional update. System actor only.
   * @throws ForbiddenError for any other actor.
   */
  async expireDue(rc: RequestContext, options: { readonly limit: number }): Promise<ExpiryResult> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const due = await this.d.orders.listExpired(this.d.db, this.d.clock.now(), options.limit);
    const counts = { card: 0, bank: 0 };
    for (const order of due) if (await this.expire(rc, order)) counts[order.paymentMethod] += 1;
    return { expired: counts.card + counts.bank, ...counts, more: due.length >= options.limit };
  }

  private async expire(rc: RequestContext, order: PaymentOrder): Promise<boolean> {
    return this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      const changed = await this.d.orders.changePaymentStatus(tx, order.id, PAYMENT_TRANSITIONS.expire, { now, stages: ["awaiting_payment"] });
      if (!changed) return false;
      const attemptsExpired = await this.d.payments.expirePendingAttempts(tx, order.id, now);
      await this.d.journal.record(tx, rc, {
        order, type: "payment.expired", details: { method: order.paymentMethod, attemptsExpired },
        messages: order.paymentMethod === "bank" ? [expiredNotice(order)] : [],
      });
      return true;
    });
  }
}
