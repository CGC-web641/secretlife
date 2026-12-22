import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { PaymentMethod } from "@/shared/schemas/checkout";
import type { AttemptStatus, Change, OrderStage, PaymentStatus } from "./state";

/** An order as payments sees it. */
export interface PaymentOrder {
  readonly id: string;
  readonly number: string;
  readonly customerId: string;
  readonly paymentMethod: PaymentMethod;
  readonly paymentStatus: PaymentStatus;
  readonly stage: OrderStage;
  readonly totalCents: number;
  readonly expiresAt: Date | null;
  readonly contactName: string;
  readonly contactEmail: string;
  readonly phone: string;
  readonly address: string;
  readonly city: string;
}

export interface OrderEventInput {
  readonly id: string;
  readonly orderId: string;
  readonly type: string;
  readonly rc: RequestContext;
  readonly data: Readonly<Record<string, unknown>>;
  readonly now: Date;
}

/**
 * Orders, as the payments module reads and changes them. Implemented by the orders module (it owns
 * the table). Every write is a conditional UPDATE: it returns false when the row wasn't in a `from`
 * state, and the caller treats that as "already handled".
 */
export interface PaymentOrderStore {
  findById(db: DbOrTx, orderId: string): Promise<PaymentOrder | null>;
  findByNumber(db: DbOrTx, number: string): Promise<PaymentOrder | null>;
  /** null for another customer's order as well as a missing one. */
  findByNumberForCustomer(db: DbOrTx, customerId: string, number: string): Promise<PaymentOrder | null>;
  changePaymentStatus(
    tx: Tx,
    orderId: string,
    change: Change<PaymentStatus>,
    options: { readonly now: Date; readonly method?: PaymentMethod; readonly stages?: readonly OrderStage[] },
  ): Promise<boolean>;
  changeStage(tx: Tx, orderId: string, change: Change<OrderStage>, options: { readonly now: Date; readonly cancelledReason?: string }): Promise<boolean>;
  markNeedsReview(tx: Tx, orderId: string, now: Date): Promise<void>;
  setExpiry(tx: Tx, orderId: string, expiresAt: Date, now: Date): Promise<void>;
  addEvent(tx: Tx, event: OrderEventInput): Promise<void>;
  /** The data of the newest event of `type` for the order, or null. */
  latestEventData(db: DbOrTx, orderId: string, type: string): Promise<Readonly<Record<string, unknown>> | null>;
  /**
   * Unpaid orders awaiting payment whose `expires_at` has passed, soonest first (the expiry job).
   * Bank orders with a submitted slip are left out: staff decide those.
   */
  listExpired(db: DbOrTx, now: Date, limit: number): Promise<PaymentOrder[]>;
}

/** The wall art an order holds (ADR 0033). Implemented by the orders module. */
export interface PaymentOrderStock {
  /** Puts back everything the order holds. */
  release(tx: Tx, orderId: string): Promise<void>;
  /** Takes returned pieces again (a late or repeated payment). False when some are gone. */
  retake(tx: Tx, orderId: string): Promise<boolean>;
  /** Orders whose failed, cancelled or expired payment wasn't repeated in time and that still hold pieces. */
  lapsed(db: DbOrTx, now: Date, limit: number): Promise<readonly { readonly id: string; readonly number: string }[]>;
  /** False when the order was paid or retried since it was listed. */
  releaseLapsed(tx: Tx, orderId: string, now: Date): Promise<boolean>;
}

export interface AttemptRecord {
  readonly id: string;
  readonly orderId: string;
  readonly attemptNo: number;
  readonly payhereOrderId: string;
  readonly amountCents: number;
  readonly amountStr: string;
  readonly status: AttemptStatus;
  readonly payherePaymentId: string | null;
  readonly createdAt: Date;
}

export interface PaymentEventRecord {
  readonly id: string;
  readonly receivedAt: Date;
  readonly payhereOrderId: string;
  /** Only for verified reports: a forged notify must never occupy the dedupe index. */
  readonly payherePaymentId: string | null;
  readonly statusCode: number;
  readonly sigValid: boolean;
  readonly amountMatch: boolean;
  readonly processed: boolean;
  readonly source: "notify" | "reconcile";
  readonly payloadRedacted: Readonly<Record<string, unknown>>;
}

export interface RefundRecord {
  readonly id: string;
  readonly orderId: string;
  readonly attemptId: string;
  readonly amountCents: number;
  readonly reason: string;
  readonly adminId: string;
  readonly now: Date;
}

/** Where a sweep of attempts stopped: the last (createdAt, id) it returned. */
export interface AttemptCursor {
  readonly createdAt: Date;
  readonly id: string;
}

/** A successful card payment, for the weekly settlement summary. */
export interface SettledAttempt {
  readonly payhereOrderId: string;
  readonly amountCents: number;
}

/** The payments module's own tables: attempts, events, refunds and bank verifications. */
export interface PaymentRepository {
  /** Pending attempts created in [from, to), oldest first, after the cursor (the reconciliation job). */
  pendingAttempts(db: DbOrTx, window: { readonly from: Date; readonly to: Date; readonly after: AttemptCursor | null; readonly limit: number }): Promise<AttemptRecord[]>;
  /** The order's pending attempts → expired. Returns how many changed. */
  expirePendingAttempts(tx: Tx, orderId: string, now: Date): Promise<number>;
  /** Attempts that succeeded (last changed) in (from, to], oldest first, at most `limit`. Consecutive weeks don't overlap. */
  succeededAttempts(db: DbOrTx, window: { readonly from: Date; readonly to: Date; readonly limit: number }): Promise<SettledAttempt[]>;
  lastAttempt(db: DbOrTx, orderId: string): Promise<AttemptRecord | null>;
  findAttempt(db: DbOrTx, attemptId: string): Promise<AttemptRecord | null>;
  findAttemptByPayhereOrderId(db: DbOrTx, payhereOrderId: string): Promise<AttemptRecord | null>;
  /** The order's successful attempt, locked FOR UPDATE so refunds are serialised. */
  lockPaidAttempt(tx: Tx, orderId: string): Promise<AttemptRecord | null>;
  insertAttempt(tx: Tx, attempt: Omit<AttemptRecord, "status" | "payherePaymentId">): Promise<void>;
  /** Also records PayHere's payment id for the attempt. */
  changeAttemptStatus(tx: Tx, attemptId: string, change: Change<AttemptStatus>, update: { readonly paymentId: string; readonly now: Date }): Promise<boolean>;
  /** False when the same payment and status code was stored before (event dedupe). */
  insertEvent(db: DbOrTx, event: PaymentEventRecord): Promise<boolean>;
  /** Refunds requested or succeeded for the order, in cents. */
  refundedCents(tx: Tx, orderId: string): Promise<number>;
  /** Refunds PayHere completed for the order, oldest first (the customer's order page). */
  succeededRefunds(db: DbOrTx, orderId: string): Promise<{ readonly amountCents: number; readonly at: Date }[]>;
  insertRefund(tx: Tx, refund: RefundRecord): Promise<void>;
  finishRefund(tx: Tx, refundId: string, result: { readonly status: "succeeded" | "failed"; readonly payhereRef: string | null; readonly now: Date }): Promise<void>;
  /** False when the order was verified before. */
  insertBankVerification(tx: Tx, row: { readonly id: string; readonly orderId: string; readonly slipUploadId: string; readonly bankRef: string; readonly verifiedBy: string; readonly verifiedAt: Date }): Promise<boolean>;
}

/** Bank slips, as payments needs them. Implemented by the uploads module. */
export interface SlipUploads {
  /** Whether `uploadId` is a verified slip uploaded for `orderId`. */
  isVerifiedSlip(db: DbOrTx, uploadId: string, orderId: string): Promise<boolean>;
}

/** Staff authorization (the auth module's AdminGuard). 401 without a session, 403 for the wrong role. */
export interface PaymentStaffGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<{ readonly id: string }>;
}

/** Customer authorization (the customers module's CustomerGuard). */
export interface PaymentCustomerGuard {
  requireCustomer(rc: RequestContext): { readonly id: string };
}

/** Merchant settings from the environment. The secret stays on the server. */
export interface PayHereConfig {
  readonly merchantId: string;
  readonly merchantSecret: string;
  /** PayHere's hosted checkout (sandbox or live). */
  readonly checkoutUrl: string;
  /** Our public origin, for the return, cancel and notify URLs. */
  readonly appUrl: string;
}
