import "server-only";

// The allowed payment transitions (prompt 08 table). Every write is a conditional UPDATE whose
// WHERE clause is the `from` set below; zero rows means the change was already made (or is no
// longer allowed), so the caller logs and stops. No other file decides which transitions exist.

export type PaymentStatus = "pending" | "paid" | "failed" | "cancelled" | "expired" | "partially_refunded" | "refunded" | "charged_back";
export type AttemptStatus = "pending" | "success" | "failed" | "cancelled" | "charged_back" | "expired";
export type OrderStage = "awaiting_payment" | "new" | "designing" | "proof_sent" | "production" | "shipped" | "cancelled";

export interface Change<S extends string> {
  readonly from: readonly S[];
  readonly to: S;
}

/** What one PayHere status does to the attempt, the order's payment status and the order's stage. */
export interface NotifyTransition {
  readonly label: "succeeded" | "pending" | "cancelled" | "failed" | "charged_back";
  readonly attempt: Change<AttemptStatus> | null;
  readonly payment: Change<PaymentStatus> | null;
  readonly stage: Change<OrderStage> | null;
}

/** Stages before shipping: a chargeback cancels these. */
export const NOT_SHIPPED: readonly OrderStage[] = ["awaiting_payment", "new", "designing", "proof_sent", "production"];

/** PayHere `status_code`s: 2 success, 0 pending, -1 cancelled, -2 failed, -3 charged back. */
export const NOTIFY_TRANSITIONS = {
  "2": {
    label: "succeeded",
    attempt: { from: ["pending", "failed", "cancelled", "expired"], to: "success" },
    payment: { from: ["pending", "failed", "cancelled", "expired"], to: "paid" },
    stage: { from: ["awaiting_payment"], to: "new" },
  },
  "0": { label: "pending", attempt: null, payment: null, stage: null },
  "-1": {
    label: "cancelled",
    attempt: { from: ["pending"], to: "cancelled" },
    payment: { from: ["pending"], to: "cancelled" },
    stage: null,
  },
  "-2": {
    label: "failed",
    attempt: { from: ["pending"], to: "failed" },
    payment: { from: ["pending"], to: "failed" },
    stage: null,
  },
  "-3": {
    label: "charged_back",
    attempt: { from: ["success"], to: "charged_back" },
    // A partial refund doesn't stop a chargeback of the rest.
    payment: { from: ["paid", "partially_refunded"], to: "charged_back" },
    stage: { from: NOT_SHIPPED, to: "cancelled" },
  },
} as const satisfies Record<string, NotifyTransition>;

export type NotifyCode = keyof typeof NOTIFY_TRANSITIONS;

export function isNotifyCode(code: string): code is NotifyCode {
  return Object.hasOwn(NOTIFY_TRANSITIONS, code);
}

/** Transitions made by staff and jobs rather than by PayHere. */
export const PAYMENT_TRANSITIONS = {
  /** The expiry job: an unpaid card or bank order lapses. */
  expire: { from: ["pending"], to: "expired" },
  refundPartial: { from: ["paid", "partially_refunded"], to: "partially_refunded" },
  refundFull: { from: ["paid", "partially_refunded"], to: "refunded" },
  /** COD collected by the courier; the order must have shipped. */
  codCollected: { from: ["pending"], to: "paid" },
  /** Bank transfer seen in the account; a late transfer for an expired order still counts. */
  bankVerified: { from: ["pending", "expired"], to: "paid" },
} as const satisfies Record<string, Change<PaymentStatus>>;

export const STAGE_TRANSITIONS = {
  /** Payment confirmed (card notify, COD phone confirmation, bank verification). */
  confirmed: { from: ["awaiting_payment"], to: "new" },
} as const satisfies Record<string, Change<OrderStage>>;
