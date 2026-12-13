import "server-only";

/**
 * PayHere's server-to-server Merchant API, used to double-check payments (Retrieval API) and for
 * refunds (Refund API). Checkout itself is a browser form POST to PayHere's hosted page and
 * needs no client.
 *
 * Checked against support.payhere.lk (Retrieval API and Refund API pages) on 2026-12-13. The
 * OAuth flow is described on those pages (the dedicated page was unavailable). Open points are
 * listed as TODO(payhere-docs) in the HTTP adapter.
 */
export type PayHerePaymentStatus = "success" | "pending" | "cancelled" | "failed" | "chargedback" | "refunded";

export interface PayHerePaymentRecord {
  readonly paymentId: string;
  /** Our per-attempt id, e.g. "SL2052-1". */
  readonly orderId: string;
  readonly status: PayHerePaymentStatus;
  /** Amount in integer cents (converted from PayHere's decimal amount at the boundary). */
  readonly amountCents: number;
  readonly currency: string;
}

export interface PayHereRefundRequest {
  readonly paymentId: string;
  /** Two-decimal amount for a partial refund; null refunds the whole payment. */
  readonly amount: string | null;
  readonly description: string;
}

export interface PayHereClient {
  /**
   * Every payment PayHere holds for one checkout order id (empty when none).
   * @throws InternalError when PayHere can't be reached or rejects the request.
   */
  retrievePayments(orderId: string): Promise<readonly PayHerePaymentRecord[]>;
  /**
   * Asks PayHere to refund a payment. Resolves with PayHere's refund reference.
   * @throws PaymentError when PayHere refuses the refund, InternalError when it can't be reached.
   */
  refund(request: PayHereRefundRequest): Promise<{ readonly reference: string }>;
}
