import { z } from "zod";
import { MAX_QTY, MIN_QTY, type PriceBreakdown } from "@/shared/pricing-display";

// Quote request (prompt 05), shared by the checkout summary and the `getQuote` action. Strict.

export const QUOTE_LIMITS = { items: 50, addOns: 10 } as const;

const uuid = z.uuid("Choose a valid item.");

export const QuoteItemInput = z.strictObject({
  productId: uuid,
  sizeId: uuid,
  colourId: uuid,
  /** Required when the product offers frame types; null otherwise. Older carts omit it. */
  frameTypeId: uuid.nullable().default(null),
  qty: z.number().int("Use a whole number.").min(MIN_QTY, `Choose at least ${MIN_QTY}.`).max(MAX_QTY, `Choose at most ${MAX_QTY}.`),
});

export const QuoteInput = z.strictObject({
  items: z.array(QuoteItemInput).min(1, "Your cart is empty.").max(QUOTE_LIMITS.items, "Your cart has too many items."),
  addOnCodes: z
    .array(z.string().regex(/^[a-z0-9_]{1,40}$/, "Choose a valid extra."))
    .max(QUOTE_LIMITS.addOns)
    .refine((codes) => new Set(codes).size === codes.length, "Each extra can be chosen once.")
    .default([]),
});
export type QuoteInput = z.input<typeof QuoteInput>;
export type QuoteItemInput = z.infer<typeof QuoteItemInput>;

/** What the server priced for each line (current catalogue values). */
export interface QuoteLineDetail extends QuoteItemInput {
  readonly kind: "personalised" | "wall_art";
  readonly sizePriceCents: number;
  readonly colourSurchargeCents: number;
  /** The frame type's price at this size; 0 without one. */
  readonly frameTypeCents: number;
  /** The discount that applied (expired discounts are ignored). */
  readonly discountPct: number | null;
}

/** The authoritative price of a cart: the engine's breakdown plus what it was computed from. */
export interface QuoteDto extends PriceBreakdown {
  readonly lineDetails: readonly QuoteLineDetail[];
  readonly addOns: readonly { readonly id: string; readonly code: string; readonly name: string; readonly priceCents: number }[];
}
