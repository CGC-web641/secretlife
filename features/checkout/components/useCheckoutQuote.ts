"use client";
import { useEffect, useMemo, useState } from "react";
import type { CartLine } from "@/features/cart";
import type { ActionResult } from "@/shared/action-result";
import type { AddOnDto, DeliverySettingsDto } from "@/shared/catalog";
import { previewOrder, type PriceBreakdown } from "@/shared/pricing-display";
import type { QuoteDto, QuoteInput } from "@/shared/schemas/pricing";

/** The `getQuote` server action (rate-limited, public). */
export type GetQuote = (input: QuoteInput) => Promise<ActionResult<QuoteDto>>;

export interface CheckoutQuote {
  /** The server's quote once it arrives for the current cart; the display mirror until then. */
  readonly totals: PriceBreakdown;
  /** True when `totals` is the server's authoritative quote for exactly this cart. */
  readonly confirmed: boolean;
  /** Why the server could not price this cart (an item changed, too many requests…). */
  readonly error: string | null;
}

const UNREACHABLE = "We couldn't confirm the latest prices. Please check your connection and try again.";

/**
 * Checkout totals: shows the instant display price, then asks the server to price the same cart and
 * shows its answer. The server value always wins; it is also what the order will charge.
 */
export function useCheckoutQuote(lines: readonly CartLine[], addOns: readonly AddOnDto[], delivery: DeliverySettingsDto, getQuote: GetQuote): CheckoutQuote {
  // The cart changes identity on every render; the serialised request is the stable key.
  const key = JSON.stringify({
    items: lines.map((l) => ({ productId: l.productId, sizeId: l.sizeId, colourId: l.colourId, frameTypeId: l.frameTypeId, qty: l.qty })),
    addOnCodes: addOns.map((a) => a.code),
  } satisfies QuoteInput);
  const request = useMemo(() => JSON.parse(key) as QuoteInput, [key]);
  const [answer, setAnswer] = useState<{ readonly key: string; readonly result: ActionResult<QuoteDto> } | null>(null);

  useEffect(() => {
    if (request.items.length === 0) return undefined;
    let live = true;
    getQuote(request).then(
      (result) => { if (live) setAnswer({ key, result }); },
      () => { if (live) setAnswer({ key, result: { ok: false, error: { code: "INTERNAL", message: UNREACHABLE } } }); },
    );
    return () => { live = false; };
  }, [key, request, getQuote]);

  const current = answer?.key === key ? answer.result : null;
  if (current?.ok) return { totals: current.data, confirmed: true, error: null };
  const preview = previewOrder({
    lines: lines.map((l) => ({ productId: l.productId, kind: l.kind, sizePriceCents: l.sizePriceCents, colourSurchargeCents: l.colourSurchargeCents, frameTypeCents: l.frameTypeCents, discountPct: l.discountPct, qty: l.qty })),
    addOns, delivery,
  });
  return { totals: preview, confirmed: false, error: current ? current.error.message : null };
}
