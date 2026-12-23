import "server-only";
import { Money } from "@/server/domain/money";
import { MAX_DISCOUNT_PCT, MAX_QTY, MIN_QTY, type PriceBreakdown, type PriceInputs, type PriceLine, type UnitPrice } from "@/shared/pricing-display";

// The pricing engine (prompt 05): every price the shop shows or charges comes from here. Pure: no
// database, clock or I/O. All arithmetic is integer cents through `Money`.
//
// Rounding rule (the only one): a discount applies per UNIT to (size price + colour surcharge +
// frame type price),
// rounding half up to the nearest cent; line totals are unit price × qty. Free delivery compares the
// subtotal only, before add-ons.
//   TODO(client): confirm free delivery excludes add-ons (default: yes).
//   TODO(client): confirm discounts also apply to the colour surcharge and the frame type (default: yes).
//
// Bad inputs are programming errors (they come from our own database rows), so they throw
// `PricingInputError` (a RangeError), which the action layer reports as an internal error.

export type { PriceBreakdown, PriceInputs, PriceLine, UnitPrice } from "@/shared/pricing-display";

export class PricingInputError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = "PricingInputError";
  }
}

function requireCents(value: number, what: string, options: { readonly positive: boolean }): Money {
  const valid = Number.isSafeInteger(value) && (options.positive ? value > 0 : value >= 0);
  if (!valid) throw new PricingInputError(`${what} must be a whole number of cents${options.positive ? " above zero" : ", zero or more"}.`);
  return Money.ofCents(value);
}

function requireDiscount(discountPct: number | null): number {
  if (discountPct === null) return 0;
  if (!Number.isSafeInteger(discountPct) || discountPct < 1 || discountPct > MAX_DISCOUNT_PCT) {
    throw new PricingInputError(`A discount must be a whole percentage from 1 to ${MAX_DISCOUNT_PCT}.`);
  }
  return discountPct;
}

function requireQty(qty: number): number {
  if (!Number.isSafeInteger(qty) || qty < MIN_QTY || qty > MAX_QTY) throw new PricingInputError(`A quantity must be from ${MIN_QTY} to ${MAX_QTY}.`);
  return qty;
}

/** One unit: (size price + colour surcharge + frame type price) less the discount, rounded half up. */
export function unitPrice(sizePriceCents: number, colourSurchargeCents: number, frameTypeCents: number, discountPct: number | null): UnitPrice {
  const base = requireCents(sizePriceCents, "A size price", { positive: true })
    .add(requireCents(colourSurchargeCents, "A colour surcharge", { positive: false }))
    .add(requireCents(frameTypeCents, "A frame type price", { positive: false }));
  const price = base.applyPercentOff(requireDiscount(discountPct));
  return { base: base.cents, discount: base.subtract(price).cents, price: price.cents };
}

/**
 * The "From Rs X" price on cards: the cheapest size plus the cheapest active colour, discounted.
 * `sizes` are each size's price with its cheapest frame type already added (when the product offers any).
 */
export function fromPrice(sizes: readonly number[], minSurcharge: number, discountPct: number | null): number {
  if (sizes.length === 0) throw new PricingInputError("A product needs at least one size to have a price.");
  sizes.forEach((cents) => requireCents(cents, "A size price", { positive: true }));
  return unitPrice(Math.min(...sizes), minSurcharge, 0, discountPct).price;
}

/** Prices a whole order. @throws PricingInputError on any invalid input. */
export function priceOrder(input: PriceInputs): PriceBreakdown {
  if (input.lines.length === 0) throw new PricingInputError("An order needs at least one line.");
  const lines = input.lines.map((line): PriceLine & { readonly discountTotal: Money } => {
    const qty = requireQty(line.qty);
    const unit = unitPrice(line.sizePriceCents, line.colourSurchargeCents, line.frameTypeCents, line.discountPct);
    return {
      unitBaseCents: unit.base, unitDiscountCents: unit.discount, unitPriceCents: unit.price,
      lineTotalCents: Money.ofCents(unit.price).multiply(qty).cents,
      discountTotal: Money.ofCents(unit.discount).multiply(qty),
    };
  });
  const subtotal = Money.sum(lines.map((line) => Money.ofCents(line.lineTotalCents)));
  const addOns = Money.sum(input.addOns.map((addOn) => requireCents(addOn.priceCents, "An add-on price", { positive: false })));
  const fee = requireCents(input.delivery.feeCents, "The delivery fee", { positive: false });
  const threshold = requireCents(input.delivery.freeThresholdCents, "The free-delivery threshold", { positive: false });
  const shipping = subtotal.cents >= threshold.cents ? Money.zero() : fee;
  return {
    lines: lines.map(({ discountTotal: _d, ...line }) => line),
    subtotalCents: subtotal.cents,
    addOnsCents: addOns.cents,
    discountCents: Money.sum(lines.map((line) => line.discountTotal)).cents,
    shippingCents: shipping.cents,
    totalCents: Money.sum([subtotal, addOns, shipping]).cents,
  };
}
