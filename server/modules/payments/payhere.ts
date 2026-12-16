import "server-only";
import { Money } from "@/server/domain/money";
import { md5Hex } from "@/server/lib/md5";

// PayHere's hash formulas (Checkout API, "Generating the hash" and "Listening to Payment
// Notification", support.payhere.lk, checked 2026-12-13). Server-only: the merchant secret
// never leaves the server, and the hash is never computed in the browser.

const upperMd5 = (text: string): string => md5Hex(text).toUpperCase();

/** PayHere's amount format: two decimals, a dot, no thousands separators ("4190.00"). */
export function formatAmount(cents: number): string {
  return Money.ofCents(cents).toPayHereAmount();
}

export interface CheckoutHashInput {
  readonly merchantId: string;
  readonly orderId: string;
  /** Already formatted with `formatAmount`. */
  readonly amount: string;
  readonly currency: "LKR";
  readonly merchantSecret: string;
}

/** `upper(md5(merchant_id + order_id + amount + currency + upper(md5(merchant_secret))))`. */
export function checkoutHash(input: CheckoutHashInput): string {
  return upperMd5(`${input.merchantId}${input.orderId}${input.amount}${input.currency}${upperMd5(input.merchantSecret)}`);
}

export interface NotifySigInput {
  readonly merchantId: string;
  readonly orderId: string;
  readonly payhereAmount: string;
  readonly payhereCurrency: string;
  readonly statusCode: string;
  readonly md5sig: string;
}

/** Compares two strings without an early exit on the first difference. Different lengths: false. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Whether `md5sig` is PayHere's signature over the notify fields:
 * `upper(md5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + upper(md5(merchant_secret))))`.
 * Exact comparison (case and whitespace matter), in constant time; never throws.
 */
export function verifyNotifySig(input: NotifySigInput, merchantSecret: string): boolean {
  const expected = upperMd5(
    `${input.merchantId}${input.orderId}${input.payhereAmount}${input.payhereCurrency}${input.statusCode}${upperMd5(merchantSecret)}`,
  );
  return constantTimeEqual(expected, input.md5sig);
}
