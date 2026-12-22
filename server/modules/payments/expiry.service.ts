import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError } from "@/server/lib/errors";
import type { OutboxMessage } from "@/server/lib/outbox/outbox";
import type { PaymentJournal } from "./journal";
import type { PaymentOrder, PaymentOrderStock, PaymentOrderStore, PaymentRepository } from "./ports";
import { PAYMENT_TRANSITIONS } from "./state";

export interface PaymentExpiryDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly orders: PaymentOrderStore;
  readonly stock: PaymentOrderStock;
  readonly payments: PaymentRepository;
  readonly journal: PaymentJournal;
}

export interface ExpiryResult {
  readonly expired: number;
  readonly card: number;
  readonly bank: number;
  /** Other unpaid orders (failed or repeated payments) whose wall art went back in stock. */
  readonly stockReturned: number;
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
 * success or bank verification still pays it (the transitions accept `expired`). Wall art held by an
 * order goes back in stock when its time to pay is over.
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
    const stock = await this.returnLapsedStock(rc, options.limit);
    return { expired: counts.card + counts.bank, ...counts, stockReturned: stock.returned, more: due.length >= options.limit || stock.more };
  }

  /** Failed and cancelled card payments never become `expired`, so their stock is returned here. */
  private async returnLapsedStock(rc: RequestContext, limit: number): Promise<{ readonly returned: number; readonly more: boolean }> {
    const now = this.d.clock.now();
    const lapsed = await this.d.stock.lapsed(this.d.db, now, limit);
    let returned = 0;
    for (const order of lapsed) {
      returned += await this.d.tx.run(async (tx) => {
        if (!(await this.d.stock.releaseLapsed(tx, order.id, now))) return 0;
        await this.d.journal.record(tx, rc, { order, type: "order.stock_returned" });
        return 1;
      });
    }
    return { returned, more: lapsed.length >= limit };
  }

  private async expire(rc: RequestContext, order: PaymentOrder): Promise<boolean> {
    return this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      const changed = await this.d.orders.changePaymentStatus(tx, order.id, PAYMENT_TRANSITIONS.expire, { now, stages: ["awaiting_payment"] });
      if (!changed) return false;
      await this.d.stock.release(tx, order.id);
      const attemptsExpired = await this.d.payments.expirePendingAttempts(tx, order.id, now);
      await this.d.journal.record(tx, rc, {
        order, type: "payment.expired", details: { method: order.paymentMethod, attemptsExpired },
        messages: order.paymentMethod === "bank" ? [expiredNotice(order)] : [],
      });
      return true;
    });
  }
}
