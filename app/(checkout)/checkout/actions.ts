"use server";
import { performCustomerAction } from "@/server/http/next-customer";
import { getQuoteAction } from "@/server/http/quote-action";
import type { ActionResult } from "@/shared/action-result";
import type { QuoteDto } from "@/shared/schemas/pricing";

/**
 * Prices the cart on the server for the checkout summary. Public (anyone may price a cart) and
 * rate-limited; the definition and its route test live in `server/http/quote-action.ts`.
 */
export async function getQuote(input: unknown): Promise<ActionResult<QuoteDto>> {
  return performCustomerAction({ ...getQuoteAction, auth: "public" }, input);
}
