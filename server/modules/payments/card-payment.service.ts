import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import { enforceRateLimit, type RateLimiter, type RateLimitRule } from "@/server/adapters/rate-limit/types";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, NotFoundError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import type { CheckoutNext } from "@/shared/schemas/checkout";
import { RetryPaymentInput } from "@/shared/schemas/payments";
import { checkoutFields, type CheckoutFormOrder } from "./checkout-form";
import type { PaymentJournal } from "./journal";
import { formatAmount } from "./payhere";
import type { AttemptRecord, PaymentCustomerGuard, PaymentOrder, PaymentOrderStock, PaymentOrderStore, PaymentRepository, PayHereConfig } from "./ports";
import type { PaymentStatus } from "./state";

/** Five card retries an hour per order. */
export const RETRY_RATE_LIMIT: RateLimitRule = { limit: 5, windowSeconds: 3600 };
const RETRYABLE: readonly PaymentStatus[] = ["failed", "cancelled", "expired"];
const CARD_WINDOW_MS = 24 * 3_600_000;

const isOverdue = (order: PaymentOrder, now: Date): boolean => order.paymentStatus === "expired" || (order.expiresAt !== null && order.expiresAt <= now);

export type PayHereForm = Extract<CheckoutNext, { type: "payhere" }>;

/** An order as the card form needs it, with the line shown on PayHere's page. */
export interface CardOrder extends CheckoutFormOrder {
  readonly id: string;
  readonly totalCents: number;
  readonly itemsSummary?: string;
}

export interface CardPaymentDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly orders: PaymentOrderStore;
  readonly stock: PaymentOrderStock;
  readonly payments: PaymentRepository;
  readonly journal: PaymentJournal;
  readonly guard: PaymentCustomerGuard;
  readonly config: PayHereConfig;
}

/**
 * Card payments on PayHere's hosted checkout: one `payment_attempts` row per try (SL2052-1,
 * SL2052-2, …), always for the order's stored total (a retry never re-prices). Implements the
 * checkout module's `CardPaymentStarter` port.
 */
export class CardPaymentService {
  constructor(private readonly d: CardPaymentDeps) {}

  /** Inside the order transaction: the first attempt and the form for PayHere. */
  async startCardPayment(tx: Tx, _rc: RequestContext, order: CardOrder): Promise<CheckoutNext> {
    return this.newAttempt(tx, order);
  }

  /** An idempotent replay of checkout: the same form while the latest attempt is still open. */
  async resumeCardPayment(db: DbOrTx, order: CardOrder): Promise<CheckoutNext> {
    const attempt = await this.d.payments.lastAttempt(db, order.id);
    if (attempt?.status !== "pending") return { type: "redirect", url: `/account/orders/${order.number}` };
    return this.form(order, attempt);
  }

  /**
   * The owner pays again after a failed, cancelled or expired payment: a new attempt for the same
   * total. An order past its time to pay gets another 24 hours, if its wall art is still in stock. Customer only; 5 an hour per order.
   * @throws UnauthorizedError, NotFoundError (not theirs or not a card order), ConflictError
   *   (paid, pending, cancelled or sold out since), RateLimitedError.
   */
  async retryCardPayment(rc: RequestContext, raw: unknown): Promise<PayHereForm> {
    const customer = this.d.guard.requireCustomer(rc);
    const { orderNumber } = parseInput(RetryPaymentInput, raw);
    const order = await this.d.orders.findByNumberForCustomer(this.d.db, customer.id, orderNumber);
    if (order?.paymentMethod !== "card") throw new NotFoundError();
    if (order.stage === "cancelled" || !RETRYABLE.includes(order.paymentStatus)) {
      throw new ConflictError("This order can't be paid again. Refresh to see its status.");
    }
    await enforceRateLimit(this.d.rateLimiter, `payment-retry:order:${order.id}`, RETRY_RATE_LIMIT);
    return this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      if (!(await this.d.stock.retake(tx, order.id))) throw new ConflictError("Some items in this order have sold out since. Please place a new order.");
      if (isOverdue(order, now)) await this.d.orders.setExpiry(tx, order.id, new Date(now.getTime() + CARD_WINDOW_MS), now);
      const form = await this.newAttempt(tx, order);
      await this.d.journal.record(tx, rc, { order, type: "payment.retry_started", details: { payhereOrderId: form.fields["order_id"] } });
      return form;
    });
  }

  private async newAttempt(tx: Tx, order: CardOrder): Promise<PayHereForm> {
    const attemptNo = ((await this.d.payments.lastAttempt(tx, order.id))?.attemptNo ?? 0) + 1;
    const attempt = {
      id: this.d.random.uuid(), orderId: order.id, attemptNo, payhereOrderId: `${order.number}-${attemptNo}`,
      amountCents: order.totalCents, amountStr: formatAmount(order.totalCents), createdAt: this.d.clock.now(),
    };
    await this.d.payments.insertAttempt(tx, attempt);
    return this.form(order, attempt);
  }

  private form(order: CardOrder, attempt: Pick<AttemptRecord, "payhereOrderId" | "amountStr">): PayHereForm {
    const items = order.itemsSummary ?? `Secret Life order ${order.number}`;
    return { type: "payhere", url: this.d.config.checkoutUrl, fields: checkoutFields(this.d.config, order, attempt, items) };
  }
}
