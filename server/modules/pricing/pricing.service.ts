import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx, Tx } from "@/server/db/client";
import { ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { offeredFrameTypes } from "@/shared/catalog";
import { QuoteInput, type QuoteDto, type QuoteItemInput, type QuoteLineDetail } from "@/shared/schemas/pricing";
import { priceOrder } from "./engine";
import type { CatalogPriceSource, CheckoutPricingRecord, CheckoutPricingSource, ProductPriceRecord } from "./ports";

export interface PricingDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly catalog: CatalogPriceSource;
  readonly settings: CheckoutPricingSource;
}

const UNAVAILABLE = {
  product: "This product is no longer available.",
  size: "This size is no longer available for this product.",
  colour: "This frame colour is no longer available for this product.",
  frameType: "This frame type is no longer available in this size. Please choose another.",
  chooseFrameType: "Choose a frame type.",
  addOn: "This extra is no longer available.",
} as const;

type FieldErrors = Record<string, string[]>;

/** The discount counts while it has no end date or the end date is still ahead. */
function liveDiscount(product: ProductPriceRecord, now: Date): number | null {
  if (product.discountPct === null) return null;
  if (product.discountEndsAt !== null && product.discountEndsAt.getTime() <= now.getTime()) return null;
  return product.discountPct;
}

/**
 * Quotes (prompt 05): loads current catalogue prices and runs the pricing engine. Public: anyone may
 * price a cart. Checkout calls it inside its own transaction so the order stores exactly these prices.
 */
export class PricingService {
  constructor(private readonly d: PricingDeps) {}

  /**
   * Prices a cart from current catalogue data. Pass `tx` to read inside the caller's transaction.
   * @throws ValidationError (with paths like `items.0.sizeId`) when a product, size, colour, frame
   *   type or extra is unknown, inactive or not offered for that product, or a needed frame type is missing.
   */
  async quote(raw: QuoteInput, tx?: Tx): Promise<QuoteDto> {
    const input = parseInput(QuoteInput, raw);
    const db = tx ?? this.d.db;
    const ids = [...new Set(input.items.map((item) => item.productId))];
    const [products, pricing] = await Promise.all([this.d.catalog.priceData(db, ids), this.d.settings.checkoutPricing(db)]);
    const byId = new Map(products.map((p) => [p.id, p]));
    const errors: FieldErrors = {};
    const now = this.d.clock.now();
    const lineDetails = input.items.flatMap((item, i) => this.lineDetail(item, byId.get(item.productId), { path: `items.${i}`, errors, now }));
    const addOns = this.addOns(input.addOnCodes, pricing, errors);
    if (Object.keys(errors).length > 0) throw new ValidationError("Some items in your cart have changed. Please review them.", errors);
    const breakdown = priceOrder({ lines: lineDetails, addOns, delivery: pricing.delivery });
    return { ...breakdown, lineDetails, addOns };
  }

  private lineDetail(
    item: QuoteItemInput,
    product: ProductPriceRecord | undefined,
    at: { readonly path: string; readonly errors: FieldErrors; readonly now: Date },
  ): QuoteLineDetail[] {
    if (product?.status !== "active") return this.fail(at, "productId", UNAVAILABLE.product);
    const size = product.sizes.find((s) => s.sizeId === item.sizeId && s.active);
    const colour = product.colours.find((c) => c.colourId === item.colourId && c.active);
    if (!size) this.fail(at, "sizeId", UNAVAILABLE.size);
    if (!colour) this.fail(at, "colourId", UNAVAILABLE.colour);
    const frameTypeCents = size ? this.frameTypeCents(item, product, at) : null;
    if (!size || !colour || frameTypeCents === null) return [];
    return [{ ...item, kind: product.kind, sizePriceCents: size.priceCents, colourSurchargeCents: colour.surchargeCents, frameTypeCents, discountPct: liveDiscount(product, at.now) }];
  }

  /**
   * The chosen frame type's price at the chosen size: 0 when the product offers none (and none was
   * sent); null after recording an error when one is needed but missing, or isn't offered in this size.
   */
  private frameTypeCents(item: QuoteItemInput, product: ProductPriceRecord, at: { readonly path: string; readonly errors: FieldErrors }): number | null {
    const activeSizes = product.sizes.filter((s) => s.active).map((s) => s.sizeId);
    const offered = offeredFrameTypes(activeSizes, product.frameTypes.filter((t) => t.active));
    if (offered.length === 0 && item.frameTypeId === null) return 0;
    const price = offered.find((t) => t.frameTypeId === item.frameTypeId)?.prices.find((p) => p.sizeId === item.sizeId);
    if (price) return price.priceCents;
    this.fail(at, "frameTypeId", item.frameTypeId === null ? UNAVAILABLE.chooseFrameType : UNAVAILABLE.frameType);
    return null;
  }

  private addOns(codes: readonly string[], pricing: CheckoutPricingRecord, errors: FieldErrors): CheckoutPricingRecord["addOns"] {
    return codes.flatMap((code, i) => {
      const addOn = pricing.addOns.find((a) => a.code === code);
      if (!addOn) (errors[`addOnCodes.${i}`] ??= []).push(UNAVAILABLE.addOn);
      return addOn ? [addOn] : [];
    });
  }

  private fail(at: { readonly path: string; readonly errors: FieldErrors }, field: string, message: string): [] {
    (at.errors[`${at.path}.${field}`] ??= []).push(message);
    return [];
  }
}
