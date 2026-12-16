import "server-only";
import { checkoutHash } from "./payhere";
import type { PayHereConfig } from "./ports";

export interface CheckoutFormOrder {
  readonly number: string;
  readonly contactName: string;
  readonly contactEmail: string;
  /** E.164 (+947XXXXXXXX). */
  readonly phone: string;
  readonly address: string;
  readonly city: string;
}

export interface CheckoutFormAttempt {
  readonly payhereOrderId: string;
  readonly amountStr: string;
}

/** "Nimali Perera" → ["Nimali", "Perera"]; a single name is used for both (PayHere requires both). */
function splitName(name: string): readonly [string, string] {
  const [first = name, ...rest] = name.trim().split(/\s+/);
  return [first, rest.length > 0 ? rest.join(" ") : first];
}

/** +94771234567 → 0771234567, as Sri Lankan customers write it (orders only hold +947XXXXXXXX). */
function localPhone(e164: string): string {
  return `0${e164.slice(3)}`;
}

/**
 * The fields of the form the browser POSTs to PayHere's hosted checkout (Checkout API, required
 * fields). The hash is computed here, on the server; no secret is ever among the fields.
 * Return and cancel URLs carry the order number only; neither changes any state.
 */
export function checkoutFields(config: PayHereConfig, order: CheckoutFormOrder, attempt: CheckoutFormAttempt, items: string): Record<string, string> {
  const [firstName, lastName] = splitName(order.contactName);
  return {
    merchant_id: config.merchantId,
    return_url: `${config.appUrl}/checkout/complete?order=${order.number}`,
    cancel_url: `${config.appUrl}/checkout?resume=${order.number}`,
    notify_url: `${config.appUrl}/api/payhere/notify`,
    order_id: attempt.payhereOrderId,
    items,
    currency: "LKR",
    amount: attempt.amountStr,
    first_name: firstName,
    last_name: lastName,
    email: order.contactEmail,
    phone: localPhone(order.phone),
    address: order.address,
    city: order.city,
    country: "Sri Lanka",
    hash: checkoutHash({ merchantId: config.merchantId, orderId: attempt.payhereOrderId, amount: attempt.amountStr, currency: "LKR", merchantSecret: config.merchantSecret }),
  };
}
