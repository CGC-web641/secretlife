import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { PayHereClient } from "@/server/adapters/payhere/types";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { Money } from "@/server/domain/money";
import { ConflictError, NotFoundError, PaymentError, ValidationError } from "@/server/lib/errors";
import type { Logger } from "@/server/lib/logger";
import { parseInput } from "@/server/lib/validation";
import { RefundInput, type RefundResultDto } from "@/shared/schemas/payments";
import type { PaymentJournal } from "./journal";
import { formatAmount } from "./payhere";
import type { AttemptRecord, PaymentOrder, PaymentOrderStore, PaymentRepository, PaymentStaffGuard } from "./ports";
import { PAYMENT_TRANSITIONS, type PaymentStatus } from "./state";

const REFUNDABLE: readonly PaymentStatus[] = ["paid", "partially_refunded"];

export interface RefundDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly payhere: PayHereClient;
  readonly orders: PaymentOrderStore;
  readonly payments: PaymentRepository;
  readonly journal: PaymentJournal;
  readonly staff: PaymentStaffGuard;
}

interface Requested {
  readonly refundId: string;
  readonly attempt: AttemptRecord & { readonly payherePaymentId: string };
  /** Refunded so far, this request included. */
  readonly totalCents: number;
}

/**
 * Card refunds through PayHere's Refund API (§12). The refund row is written as `requested`
 * before PayHere is called (no HTTP inside a transaction), then finished as `succeeded` or
 * `failed`. Requested and succeeded refunds together never exceed what was paid.
 */
export class RefundService {
  constructor(private readonly d: RefundDeps) {}

  /**
   * Owner only. Refunds part or all of a paid card order; the payment status becomes
   * `partially_refunded` or `refunded`. The stage is the owner's separate decision.
   * @throws UnauthorizedError, ForbiddenError (designer), NotFoundError, ValidationError (not a
   *   card order), ConflictError (not paid, or more than is left), PaymentError (PayHere refused or failed).
   */
  async refund(rc: RequestContext, raw: unknown): Promise<RefundResultDto> {
    const admin = await this.d.staff.requireRole(rc, "owner");
    const input = parseInput(RefundInput, raw);
    const order = await this.d.orders.findByNumber(this.d.db, input.orderNumber);
    if (!order) throw new NotFoundError();
    // TODO(client): bank-transfer refunds are paid back by hand; record them here once the owner decides how.
    if (order.paymentMethod !== "card") throw new ValidationError("Cash and bank-transfer payments are refunded outside the site.");
    if (!REFUNDABLE.includes(order.paymentStatus)) throw new ConflictError("Only a paid order can be refunded.");
    const requested = await this.request(rc, order, { ...input, adminId: admin.id });
    const whole = input.amountCents === requested.attempt.amountCents;
    let reference: string;
    try {
      ({ reference } = await this.d.payhere.refund({ paymentId: requested.attempt.payherePaymentId, amount: whole ? null : formatAmount(input.amountCents), description: input.reason }));
    } catch (error) {
      // TODO(payhere-docs): a timeout may hide a refund PayHere did make; the owner checks the PayHere portal before retrying.
      await this.fail(rc, order, requested.refundId, error);
      throw new PaymentError("PayHere couldn't process the refund. Nothing was refunded; try again later.");
    }
    // Only after PayHere said yes: a database failure from here on never marks a real refund failed.
    return this.succeed(rc, order, requested, { amountCents: input.amountCents, reference });
  }

  private async request(rc: RequestContext, order: PaymentOrder, input: { readonly amountCents: number; readonly reason: string; readonly adminId: string }): Promise<Requested> {
    return this.d.tx.run(async (tx) => {
      const attempt = await this.d.payments.lockPaidAttempt(tx, order.id);
      if (!attempt?.payherePaymentId) throw new ConflictError("This order has no card payment to refund.");
      const already = await this.d.payments.refundedCents(tx, order.id);
      const left = attempt.amountCents - already;
      if (input.amountCents > left) throw new ConflictError(`That's more than is left to refund (${Money.ofCents(Math.max(0, left)).format()}).`);
      const refundId = this.d.random.uuid();
      await this.d.payments.insertRefund(tx, { id: refundId, orderId: order.id, attemptId: attempt.id, amountCents: input.amountCents, reason: input.reason, adminId: input.adminId, now: this.d.clock.now() });
      await this.d.journal.record(tx, rc, { order, type: "refund.requested", details: { refundId, amountCents: input.amountCents } });
      return { refundId, attempt: { ...attempt, payherePaymentId: attempt.payherePaymentId }, totalCents: already + input.amountCents };
    });
  }

  private async succeed(rc: RequestContext, order: PaymentOrder, r: Requested, result: { readonly amountCents: number; readonly reference: string }): Promise<RefundResultDto> {
    const full = r.totalCents >= r.attempt.amountCents;
    const to = full ? PAYMENT_TRANSITIONS.refundFull : PAYMENT_TRANSITIONS.refundPartial;
    return this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      await this.d.payments.finishRefund(tx, r.refundId, { status: "succeeded", payhereRef: result.reference, now });
      const changed = await this.d.orders.changePaymentStatus(tx, order.id, to, { now });
      // A chargeback in between: the refund still happened, but the owner must look at it.
      if (!changed) await this.d.journal.flagForReview(tx, rc, { order, reason: "refund_after_status_change", details: { refundId: r.refundId } });
      await this.d.journal.record(tx, rc, {
        order, type: "refund.succeeded", details: { refundId: r.refundId, amountCents: result.amountCents },
        messages: [{ type: "payment.refunded", payload: { orderId: order.id, number: order.number, amountCents: result.amountCents }, dedupeKey: `payment.refunded:${r.refundId}` }],
      });
      return { orderNumber: order.number, paymentStatus: changed ? to.to : order.paymentStatus, stage: order.stage, refundedCents: r.totalCents };
    });
  }

  private async fail(rc: RequestContext, order: PaymentOrder, refundId: string, error: unknown): Promise<void> {
    this.d.log.warn("payments.refund_failed", { orderId: order.id, refundId, error });
    await this.d.tx.run(async (tx) => {
      await this.d.payments.finishRefund(tx, refundId, { status: "failed", payhereRef: null, now: this.d.clock.now() });
      await this.d.journal.record(tx, rc, { order, type: "refund.failed", details: { refundId } });
    });
  }
}
