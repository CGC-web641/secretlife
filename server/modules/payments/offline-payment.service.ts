import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import { enforceRateLimit, type RateLimiter, type RateLimitRule } from "@/server/adapters/rate-limit/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import type { PaymentMethod } from "@/shared/schemas/checkout";
import { StaffOrderInput, SubmitBankSlipInput, VerifyBankPaymentInput, type PaymentStateDto } from "@/shared/schemas/payments";
import type { PaymentJournal } from "./journal";
import type { PaymentCustomerGuard, PaymentOrder, PaymentOrderStore, PaymentRepository, PaymentStaffGuard, SlipUploads } from "./ports";
import { PAYMENT_TRANSITIONS, STAGE_TRANSITIONS, type PaymentStatus } from "./state";

/** Slip submissions per order per hour. */
export const SLIP_RATE_LIMIT: RateLimitRule = { limit: 10, windowSeconds: 3600 };
const SLIP_EVENT = "payment.slip_submitted";
const OPEN_BANK: readonly PaymentStatus[] = ["pending", "expired"];

export interface OfflinePaymentDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly orders: PaymentOrderStore;
  readonly payments: Pick<PaymentRepository, "insertBankVerification">;
  readonly slips: SlipUploads;
  readonly journal: PaymentJournal;
  readonly staff: PaymentStaffGuard;
  readonly customers: PaymentCustomerGuard;
}

const state = (order: PaymentOrder, paymentStatus: PaymentStatus, stage: string): PaymentStateDto => ({ orderNumber: order.number, paymentStatus, stage });
const succeeded = (order: PaymentOrder, method: PaymentMethod) => ({ type: "payment.succeeded", payload: { orderId: order.id, number: order.number, method }, dedupeKey: `payment.succeeded:${order.id}` });

/**
 * Cash on delivery and bank transfer: payments staff confirm by hand. COD is confirmed by phone
 * (stage → new) and marked paid once collected; a bank transfer is paid when the owner matches
 * the customer's slip to the bank statement.
 */
export class OfflinePaymentService {
  constructor(private readonly d: OfflinePaymentDeps) {}

  /**
   * Staff (owner or designer) confirmed a COD order by phone: stage awaiting_payment → new.
   * @throws UnauthorizedError, ForbiddenError, NotFoundError, ValidationError (not COD), ConflictError (already confirmed).
   */
  async confirmCod(rc: RequestContext, raw: unknown): Promise<PaymentStateDto> {
    const admin = await this.d.staff.requireRole(rc, "owner", "designer");
    const order = await this.staffOrder(raw, "cod");
    return this.d.tx.run(async (tx) => {
      if (!(await this.d.orders.confirmCod(tx, order.id, admin.id, this.d.clock.now()))) throw new ConflictError("This order is no longer waiting for confirmation.");
      await this.d.journal.record(tx, rc, { order, type: "payment.cod_confirmed", messages: [{ type: "order.confirmed", payload: { orderId: order.id, number: order.number, method: "cod" }, dedupeKey: `order.confirmed:${order.id}` }] });
      return state(order, order.paymentStatus, "new");
    });
  }

  /**
   * Owner: the courier collected the cash for a shipped COD order → paid.
   * @throws UnauthorizedError, ForbiddenError (designer), NotFoundError, ValidationError, ConflictError (not shipped, or already paid).
   */
  async markCodCollected(rc: RequestContext, raw: unknown): Promise<PaymentStateDto> {
    await this.d.staff.requireRole(rc, "owner");
    const order = await this.staffOrder(raw, "cod");
    return this.d.tx.run(async (tx) => {
      const changed = await this.d.orders.changePaymentStatus(tx, order.id, PAYMENT_TRANSITIONS.codCollected, { now: this.d.clock.now(), method: "cod", stages: ["shipped"] });
      if (!changed) throw new ConflictError("Only an unpaid order that has shipped can be marked collected.");
      await this.d.journal.record(tx, rc, { order, type: "payment.cod_collected", messages: [succeeded(order, "cod")] });
      return state(order, "paid", order.stage);
    });
  }

  /**
   * The owner of a bank-transfer order submits their verified slip upload. Staff are alerted.
   * @throws UnauthorizedError, NotFoundError (not theirs, not bank), ConflictError (already paid
   *   or cancelled), ValidationError (no verified slip), RateLimitedError.
   */
  async submitBankSlip(rc: RequestContext, raw: unknown): Promise<PaymentStateDto> {
    const customer = this.d.customers.requireCustomer(rc);
    const { orderNumber, uploadId } = parseInput(SubmitBankSlipInput, raw);
    const order = await this.d.orders.findByNumberForCustomer(this.d.db, customer.id, orderNumber);
    if (order?.paymentMethod !== "bank") throw new NotFoundError();
    if (!OPEN_BANK.includes(order.paymentStatus) || order.stage === "cancelled") throw new ConflictError("This order doesn't need a slip any more.");
    await enforceRateLimit(this.d.rateLimiter, `bank-slip:order:${order.id}`, SLIP_RATE_LIMIT);
    if (!(await this.d.slips.isVerifiedSlip(this.d.db, uploadId, order.id))) {
      throw new ValidationError("Upload your slip and wait for it to finish first.", { uploadId: ["Upload your slip first."] });
    }
    await this.d.tx.run((tx) => this.d.journal.record(tx, rc, {
      order, type: SLIP_EVENT, details: { uploadId },
      messages: [{ type: "payment.slip_submitted", payload: { orderId: order.id, number: order.number, uploadId }, dedupeKey: `payment.slip_submitted:${uploadId}` }],
    }));
    return state(order, order.paymentStatus, order.stage);
  }

  /**
   * Owner: the transfer is in the bank account → paid, stage new, a `bank_verifications` row.
   * @throws UnauthorizedError, ForbiddenError (designer), NotFoundError, ValidationError (no slip), ConflictError (verified before).
   */
  async verifyBankPayment(rc: RequestContext, raw: unknown): Promise<PaymentStateDto> {
    const admin = await this.d.staff.requireRole(rc, "owner");
    const { orderNumber, bankRef } = parseInput(VerifyBankPaymentInput, raw);
    const order = await this.staffOrder({ orderNumber }, "bank");
    const slip = await this.d.orders.latestEventData(this.d.db, order.id, SLIP_EVENT);
    const slipUploadId = typeof slip?.["uploadId"] === "string" ? slip["uploadId"] : null;
    if (!slipUploadId) throw new ValidationError("The customer hasn't sent a slip for this order yet.");
    return this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      const recorded = await this.d.payments.insertBankVerification(tx, { id: this.d.random.uuid(), orderId: order.id, slipUploadId, bankRef, verifiedBy: admin.id, verifiedAt: now });
      const paid = recorded && (await this.d.orders.changePaymentStatus(tx, order.id, PAYMENT_TRANSITIONS.bankVerified, { now, method: "bank" }));
      if (!paid) throw new ConflictError("This payment was verified already.");
      const moved = await this.d.orders.changeStage(tx, order.id, STAGE_TRANSITIONS.confirmed, { now });
      await this.d.journal.record(tx, rc, { order, type: "payment.bank_verified", details: { uploadId: slipUploadId }, messages: [succeeded(order, "bank")] });
      return state(order, "paid", moved ? "new" : order.stage);
    });
  }

  private async staffOrder(raw: unknown, method: PaymentMethod): Promise<PaymentOrder> {
    const { orderNumber } = parseInput(StaffOrderInput, raw);
    const order = await this.d.orders.findByNumber(this.d.db, orderNumber);
    if (!order) throw new NotFoundError();
    if (order.paymentMethod !== method) throw new ValidationError(method === "cod" ? "This isn't a cash-on-delivery order." : "This isn't a bank-transfer order.");
    return order;
  }
}
