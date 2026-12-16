import "server-only";
import type { PayHereClient, PayHerePaymentRecord } from "@/server/adapters/payhere/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { InternalError, NotFoundError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { StaffOrderInput, type RetrievalResultDto } from "@/shared/schemas/payments";
import type { PaymentJournal } from "./journal";
import { formatAmount } from "./payhere";
import type { AttemptRecord, PaymentOrderStore, PaymentRepository, PaymentStaffGuard } from "./ports";
import type { VerifiedPaymentService } from "./verified-payment.service";

export interface RetrievalDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly payhere: PayHereClient;
  readonly orders: PaymentOrderStore;
  readonly payments: PaymentRepository;
  readonly journal: PaymentJournal;
  readonly verified: VerifiedPaymentService;
  readonly staff: PaymentStaffGuard;
}

/** PayHere's record for the attempt: the one with its payment id, else a successful one, else any. */
function pick(records: readonly PayHerePaymentRecord[], attempt: AttemptRecord): PayHerePaymentRecord | undefined {
  return records.find((r) => r.paymentId === attempt.payherePaymentId) ?? records.find((r) => r.status === "success") ?? records[0];
}

/**
 * PayHere's record → the notify status code applied for it. A failed or cancelled payment is applied
 * too (prompt 12: the customer is told and can retry); pending and refunded change nothing here.
 */
const STATUS_CODE: Partial<Record<PayHerePaymentRecord["status"], string>> = { success: "2", chargedback: "-3", failed: "-2", cancelled: "-1" };

/**
 * The Retrieval API double-check (§8.1) and reconciliation. A success we recorded must match
 * PayHere's record (status and amount); a mismatch flags the order for review and alerts the
 * owner. A payment PayHere has but we missed is applied through `processVerifiedNotify` with
 * source `reconcile`, the same path as a notify. A PayHere outage changes nothing (the job retries).
 */
export class RetrievalService {
  constructor(private readonly d: RetrievalDeps) {}

  /**
   * Re-checks one attempt. Callers: the jobs module (system actor) or staff (owner, designer).
   * @throws UnauthorizedError, ForbiddenError, NotFoundError, InternalError (PayHere unreachable).
   */
  async confirmWithRetrieval(rc: RequestContext, attemptId: string): Promise<RetrievalResultDto> {
    await this.authorize(rc);
    const attempt = await this.d.payments.findAttempt(this.d.db, attemptId);
    if (!attempt) throw new NotFoundError();
    return this.check(rc, attempt);
  }

  /** Staff: re-check the latest card attempt of an order. Same errors as `confirmWithRetrieval`. */
  async recheckOrder(rc: RequestContext, raw: unknown): Promise<RetrievalResultDto> {
    await this.authorize(rc);
    const { orderNumber } = parseInput(StaffOrderInput, raw);
    const order = await this.d.orders.findByNumber(this.d.db, orderNumber);
    const attempt = order ? await this.d.payments.lastAttempt(this.d.db, order.id) : null;
    if (!attempt) throw new NotFoundError();
    return this.check(rc, attempt);
  }

  private async authorize(rc: RequestContext): Promise<void> {
    if (rc.actor.type === "system") return;
    await this.d.staff.requireRole(rc, "owner", "designer");
  }

  private async check(rc: RequestContext, attempt: AttemptRecord): Promise<RetrievalResultDto> {
    const record = pick(await this.d.payhere.retrievePayments(attempt.payhereOrderId), attempt);
    // A recorded success must still be there; a chargeback we missed is applied like any report.
    if (attempt.status === "success" && record?.status !== "chargedback") return this.confirmRecorded(rc, attempt, record);
    if (!record) return { outcome: "not_found" };
    return this.reconcile(rc, attempt, record);
  }

  private async confirmRecorded(rc: RequestContext, attempt: AttemptRecord, record: PayHerePaymentRecord | undefined): Promise<RetrievalResultDto> {
    const amountMatches = record !== undefined && record.amountCents === attempt.amountCents && record.currency === "LKR";
    if (amountMatches && (record.status === "success" || record.status === "refunded")) return { outcome: "match" };
    await this.flag(rc, attempt, record);
    return { outcome: "mismatch" };
  }

  /** PayHere knows something we don't: apply it through the same path as a notify. */
  private async reconcile(rc: RequestContext, attempt: AttemptRecord, record: PayHerePaymentRecord): Promise<RetrievalResultDto> {
    const statusCode = STATUS_CODE[record.status];
    if (!statusCode) return { outcome: "match" };
    const outcome = await this.d.verified.processVerifiedNotify(rc, {
      payhereOrderId: attempt.payhereOrderId, paymentId: record.paymentId, statusCode, amount: formatAmount(record.amountCents), currency: record.currency,
      redacted: { order_id: record.orderId, payment_id: record.paymentId, status: record.status, amount_cents: record.amountCents, currency: record.currency },
    }, "reconcile");
    if (outcome === "amount_mismatch") return { outcome: "mismatch" };
    return { outcome: outcome === "applied" ? "applied" : "match" };
  }

  private async flag(rc: RequestContext, attempt: AttemptRecord, record: PayHerePaymentRecord | undefined): Promise<void> {
    const order = await this.d.orders.findById(this.d.db, attempt.orderId);
    if (!order) throw new InternalError("A payment attempt has no order");
    const details = { payhereOrderId: attempt.payhereOrderId, expectedCents: attempt.amountCents, payhereStatus: record?.status ?? "missing", payhereCents: record?.amountCents ?? null };
    await this.d.tx.run((tx) => this.d.journal.flagForReview(tx, rc, { order, reason: "retrieval_mismatch", details }));
  }
}
