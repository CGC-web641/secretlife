import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { InternalError } from "@/server/lib/errors";
import type { OutboxMessage } from "@/server/lib/outbox/outbox";
import { alert, type PaymentJournal } from "./journal";
import type { AttemptRecord, PaymentOrder, PaymentOrderStock, PaymentOrderStore, PaymentRepository } from "./ports";
import { isNotifyCode, NOT_SHIPPED, NOTIFY_TRANSITIONS, type NotifyCode } from "./state";

/** A payment report whose origin is proven: a notify with a valid signature, or a Retrieval API answer. */
export interface PaymentReport {
  /** Our attempt id, e.g. "SL2052-1". */
  readonly payhereOrderId: string;
  readonly paymentId: string;
  /** PayHere status code as sent ("2", "0", "-1", "-2", "-3"). */
  readonly statusCode: string;
  /** Exactly as PayHere sent it, compared with the attempt's `amount_str`. */
  readonly amount: string;
  readonly currency: string;
  /** What gets stored: no card holder name, expiry or full card number. */
  readonly redacted: Readonly<Record<string, unknown>>;
}

export type ReportOutcome = "applied" | "no_change" | "duplicate" | "unknown_order" | "amount_mismatch" | "unknown_status";

export interface VerifiedPaymentDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly orders: PaymentOrderStore;
  readonly stock: PaymentOrderStock;
  readonly payments: PaymentRepository;
  readonly journal: PaymentJournal;
}

interface Applying {
  readonly attempt: AttemptRecord;
  readonly order: PaymentOrder;
  readonly code: NotifyCode;
  readonly report: PaymentReport;
  readonly source: "notify" | "reconcile";
}

/**
 * The only code that marks a card payment paid (R1): the notify handler and reconciliation both
 * call `processVerifiedNotify`. The event row, the conditional updates, the audit row and the
 * outbox messages commit together, or not at all (so PayHere's retry starts clean).
 */
export class VerifiedPaymentService {
  constructor(private readonly d: VerifiedPaymentDeps) {}

  /**
   * Applies a verified report once: the event dedupe (payment id + status code) turns a repeat into
   * `duplicate`. Unknown attempts are stored and ignored; an amount or currency mismatch is stored,
   * flagged for review and alerted, and changes nothing else. Caller: notify (actor `payhere`) or
   * the reconciliation path. Throws only on infrastructure failure.
   */
  async processVerifiedNotify(rc: RequestContext, report: PaymentReport, source: "notify" | "reconcile"): Promise<ReportOutcome> {
    const attempt = await this.d.payments.findAttemptByPayhereOrderId(this.d.db, report.payhereOrderId);
    const amountMatch = attempt !== null && report.amount === attempt.amountStr && report.currency === "LKR";
    const code = isNotifyCode(report.statusCode) ? report.statusCode : null;
    return this.d.tx.run(async (tx) => {
      const stored = await this.d.payments.insertEvent(tx, {
        id: this.d.random.uuid(), receivedAt: this.d.clock.now(), payhereOrderId: report.payhereOrderId, payherePaymentId: report.paymentId,
        statusCode: Number(report.statusCode), sigValid: true, amountMatch, processed: amountMatch && code !== null, source, payloadRedacted: report.redacted,
      });
      if (!stored) return "duplicate";
      if (!attempt) return "unknown_order";
      const order = await this.d.orders.findById(tx, attempt.orderId);
      if (!order) throw new InternalError("A payment attempt has no order");
      if (!amountMatch) {
        await this.d.journal.flagForReview(tx, rc, { order: order, reason: "amount_mismatch", details: { payhereOrderId: report.payhereOrderId, expected: attempt.amountStr, received: report.amount, currency: report.currency } });
        return "amount_mismatch";
      }
      return code === null ? "unknown_status" : this.apply(tx, rc, { attempt, order, code, report, source });
    });
  }

  /**
   * A chargeback (-3) on a paid order: an order that hasn't shipped is cancelled; the owner is
   * alerted either way (a shipped order needs a decision about the goods).
   */
  async handleChargeback(tx: Tx, rc: RequestContext, attempt: AttemptRecord, order: PaymentOrder): Promise<void> {
    const now = this.d.clock.now();
    const cancelled = await this.d.orders.changeStage(tx, order.id, { from: NOT_SHIPPED, to: "cancelled" }, { now, cancelledReason: "Payment charged back" });
    if (cancelled) await this.d.stock.release(tx, order.id);
    await this.d.journal.record(tx, rc, {
      order, type: "payment.chargeback_handled", details: { payhereOrderId: attempt.payhereOrderId, orderCancelled: cancelled },
      messages: [alert(order, "chargeback")],
    });
  }

  private async apply(tx: Tx, rc: RequestContext, a: Applying): Promise<ReportOutcome> {
    const t = NOTIFY_TRANSITIONS[a.code];
    if (!t.payment || !t.attempt) return "no_change";
    const now = this.d.clock.now();
    const attemptChanged = await this.d.payments.changeAttemptStatus(tx, a.attempt.id, t.attempt, { paymentId: a.report.paymentId, now });
    const paymentChanged = await this.d.orders.changePaymentStatus(tx, a.order.id, t.payment, { now });
    if (!paymentChanged) {
      // Another attempt already paid this order: the customer may have paid twice.
      if (a.code === "2" && attemptChanged) await this.d.journal.flagForReview(tx, rc, { order: a.order, reason: "duplicate_payment", details: { payhereOrderId: a.attempt.payhereOrderId } });
      return "no_change";
    }
    if (a.code === "-3") await this.handleChargeback(tx, rc, a.attempt, a.order);
    else if (t.stage) await this.d.orders.changeStage(tx, a.order.id, t.stage, { now });
    if (a.code === "2") await this.checkPaidOrder(tx, rc, a);
    await this.d.journal.record(tx, rc, {
      order: a.order, type: `payment.${t.label}`,
      details: { payhereOrderId: a.attempt.payhereOrderId, attemptNo: a.attempt.attemptNo, source: a.source },
      messages: this.messages(a),
    });
    return "applied";
  }

  /** Money arrived for a cancelled order, or after its wall art was sold to someone else: the owner decides. */
  private async checkPaidOrder(tx: Tx, rc: RequestContext, { order, attempt }: Applying): Promise<void> {
    const details = { payhereOrderId: attempt.payhereOrderId };
    if (order.stage === "cancelled") await this.d.journal.flagForReview(tx, rc, { order, reason: "paid_after_cancel", details });
    else if (!(await this.d.stock.retake(tx, order.id))) await this.d.journal.flagForReview(tx, rc, { order, reason: "paid_but_out_of_stock", details });
  }

  private messages(a: Applying): OutboxMessage[] {
    const { order, attempt } = a;
    if (a.code === "2") {
      const out: OutboxMessage[] = [{ type: "payment.succeeded", payload: { orderId: order.id, number: order.number, method: "card" }, dedupeKey: `payment.succeeded:${order.id}` }];
      // The jobs module double-checks every notified success with the Retrieval API (§8.1).
      if (a.source === "notify") out.push({ type: "payment.retrieval_check", payload: { attemptId: attempt.id }, dedupeKey: `payment.retrieval_check:${attempt.id}` });
      return out;
    }
    if (a.code === "-1" || a.code === "-2") {
      return [{ type: "payment.failed", payload: { orderId: order.id, number: order.number, statusCode: Number(a.code) }, dedupeKey: `payment.failed:${attempt.id}:${a.code}` }];
    }
    return [];
  }
}
