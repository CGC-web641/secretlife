"use server";
import { createOrderAction, validateCartAction } from "@/server/http/checkout-actions";
import { cartCookie, performCustomerAction } from "@/server/http/next-customer";
import { getQuoteAction } from "@/server/http/quote-action";
import type { ActionResult } from "@/shared/action-result";
import type { CartValidationDto, CreateOrderResultDto } from "@/shared/schemas/checkout";
import type { QuoteDto } from "@/shared/schemas/pricing";

/**
 * Prices the cart on the server for the checkout summary. Public (anyone may price a cart) and
 * rate-limited; the definition and its route test live in `server/http/quote-action.ts`.
 */
export async function getQuote(input: unknown): Promise<ActionResult<QuoteDto>> {
  return performCustomerAction({ ...getQuoteAction, auth: "public" }, input);
}

/** Step 1 "Continue": reports missing photos, unavailable options and price changes. Customers only. */
export async function validateCart(input: unknown): Promise<ActionResult<CartValidationDto>> {
  return performCustomerAction({ ...validateCartAction, auth: "customer" }, input);
}

/** Places the order (one transaction, idempotent per key). Verified customers only; see `server/http/checkout-actions.ts`. */
export async function createOrder(input: unknown): Promise<ActionResult<CreateOrderResultDto>> {
  return performCustomerAction({ ...createOrderAction(await cartCookie()), auth: "customer" }, input);
}
