// Display mirror of the server pricing engine (`server/modules/pricing/engine.ts`, prompt 05).
// Client-safe and instant, for the product page, cart drawer and checkout summary while the server
// quote loads. The server value is authoritative; `display-parity.unit.test.ts` checks the two agree.
//
// One rounding rule: a discount applies per unit to (size price + colour surcharge + frame type price), rounding half up
// to the nearest cent. Free delivery compares the subtotal only (add-ons are excluded).

export const MIN_QTY = 1;
export const MAX_QTY = 10;
/** The highest discount the catalogue accepts, so a unit price never reaches zero. */
export const MAX_DISCOUNT_PCT = 90;

export interface PriceLineInput {
  readonly productId: string;
  readonly kind: "personalised" | "wall_art";
  readonly sizePriceCents: number;
  readonly colourSurchargeCents: number;
  /** The chosen frame type's price at this size; 0 when the product offers no frame types. */
  readonly frameTypeCents: number;
  /** Already filtered for expiry by the caller. */
  readonly discountPct: number | null;
  readonly qty: number;
}

export interface PriceInputs {
  readonly lines: readonly PriceLineInput[];
  readonly addOns: readonly { readonly code: string; readonly priceCents: number }[];
  readonly delivery: { readonly feeCents: number; readonly freeThresholdCents: number };
}

export interface PriceLine {
  readonly unitBaseCents: number;
  readonly unitDiscountCents: number;
  readonly unitPriceCents: number;
  readonly lineTotalCents: number;
}

export interface PriceBreakdown {
  readonly lines: readonly PriceLine[];
  /** Sum of the line totals (discounts are already inside). */
  readonly subtotalCents: number;
  readonly addOnsCents: number;
  /** Sum of unit discount × qty; informational, already inside the subtotal. */
  readonly discountCents: number;
  /** 0 when the subtotal (before add-ons) reaches the threshold. */
  readonly shippingCents: number;
  /** subtotal + add-ons + shipping. */
  readonly totalCents: number;
}

export interface UnitPrice {
  readonly base: number;
  readonly discount: number;
  readonly price: number;
}

/** Price after a whole-percent discount, rounded half up to the cent (4990 at 15% → 4242). */
export function salePriceCents(cents: number, discountPct: number | null): number {
  if (!discountPct) return cents;
  return Math.floor((cents * (100 - discountPct) + 50) / 100);
}

/** One unit: (size + colour surcharge + frame type), then the discount. */
export function previewUnitPrice(sizePriceCents: number, colourSurchargeCents: number, frameTypeCents: number, discountPct: number | null): UnitPrice {
  const base = sizePriceCents + colourSurchargeCents + frameTypeCents;
  const price = salePriceCents(base, discountPct);
  return { base, discount: base - price, price };
}

/** Shipping for a subtotal: free at or above the threshold. */
export function previewShippingCents(subtotalCents: number, delivery: PriceInputs["delivery"]): number {
  return subtotalCents >= delivery.freeThresholdCents ? 0 : delivery.feeCents;
}

/** How much more the shopper needs to spend for free delivery (0 once reached). */
export function freeDeliveryRemainingCents(subtotalCents: number, freeThresholdCents: number): number {
  return Math.max(0, freeThresholdCents - subtotalCents);
}

/** What a line needs to be priced (cart lines carry these from the product page). */
export type PricedLine = Pick<PriceLineInput, "sizePriceCents" | "colourSurchargeCents" | "frameTypeCents" | "discountPct" | "qty">;

/** One line: unit price and line total. */
export function previewLine(line: PricedLine): PriceLine {
  const unit = previewUnitPrice(line.sizePriceCents, line.colourSurchargeCents, line.frameTypeCents, line.discountPct);
  return { unitBaseCents: unit.base, unitDiscountCents: unit.discount, unitPriceCents: unit.price, lineTotalCents: unit.price * line.qty };
}

/** Sum of line totals (what free delivery compares against). */
export function previewSubtotalCents(lines: readonly PricedLine[]): number {
  return lines.reduce((sum, line) => sum + previewLine(line).lineTotalCents, 0);
}

/** The whole order, as the engine prices it. No validation: inputs come from the server's own DTOs. */
export function previewOrder(input: PriceInputs): PriceBreakdown {
  const lines = input.lines.map(previewLine);
  const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const discountCents = lines.reduce((sum, line, i) => sum + line.unitDiscountCents * (input.lines[i]?.qty ?? 0), 0);
  const addOnsCents = input.addOns.reduce((sum, addOn) => sum + addOn.priceCents, 0);
  const shippingCents = lines.length === 0 ? 0 : previewShippingCents(subtotalCents, input.delivery);
  return { lines, subtotalCents, addOnsCents, discountCents, shippingCents, totalCents: subtotalCents + addOnsCents + shippingCents };
}
