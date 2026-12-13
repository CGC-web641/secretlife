import "server-only";
import { QuoteInput, type QuoteDto } from "@/shared/schemas/pricing";
import type { ActionDefinition } from "./action";

/** `getQuote` is public; this stops one visitor from hammering the catalogue reads (60 a minute per IP). */
export const QUOTE_RATE_LIMIT = { limit: 60, windowSeconds: 60 } as const;

/**
 * The checkout summary's server price (prompt 05): same-origin, strict schema, body limit and the
 * rate limit run before the pricing module quotes the cart. Returns `{ ok, data }` like every action.
 */
export const getQuoteAction: ActionDefinition<typeof QuoteInput, QuoteDto> = {
  name: "pricing.getQuote",
  schema: QuoteInput,
  auth: "public",
  handler: async ({ container, rc }, input) => {
    await container.enforceRateLimit(`quote:ip:${rc.ip ?? "unknown"}`, QUOTE_RATE_LIMIT);
    return container.pricing.quotes.quote(input);
  },
};
