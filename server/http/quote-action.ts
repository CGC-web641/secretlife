import "server-only";
import { QuoteInput, type QuoteDto } from "@/shared/schemas/pricing";
import type { ActionDefinition } from "./action";

/**
 * The checkout summary's server price (prompt 05): the edge rate limit (`api`), same-origin, strict
 * schema and body limit run before the pricing module quotes the cart. Returns `{ ok, data }` like every action.
 */
export const getQuoteAction: ActionDefinition<typeof QuoteInput, QuoteDto> = {
  // @public: prices a cart for anyone browsing; reads the catalogue only, never accepts prices
  name: "pricing.getQuote",
  schema: QuoteInput,
  auth: "public",
  handler: async ({ container }, input) => container.pricing.quotes.quote(input),
};
