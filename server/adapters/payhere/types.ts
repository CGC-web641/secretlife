import "server-only";

/**
 * PayHere server-to-server API, used by reconciliation and refunds. Checkout itself is a
 * browser form POST to PayHere's hosted page and needs no client.
 *
 * TODO(payhere-docs): confirm the Retrieval/Refund API shapes, the OAuth token flow
 * (App ID + App Secret) and the status codes before the payments module implements the
 * HTTP client. Everything here is a placeholder shape for the fake.
 */
export type PayHerePaymentStatus = "success" | "pending" | "cancelled" | "failed" | "chargedback";

export interface PayHerePaymentRecord {
  readonly paymentId: string;
  /** Our per-attempt id, e.g. "SL2052-1". */
  readonly orderId: string;
  readonly status: PayHerePaymentStatus;
  /** Amount in integer cents (converted from PayHere's decimal string at the boundary). */
  readonly amountCents: number;
  readonly currency: "LKR";
}

export interface PayHereClient {
  retrievePayments(orderId: string): Promise<readonly PayHerePaymentRecord[]>;
}
