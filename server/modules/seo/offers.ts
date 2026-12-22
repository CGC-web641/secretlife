import "server-only";

import { unitPrice } from "@/server/modules/pricing";
import type { ProductDto } from "@/shared/catalog";
import { sizeDims } from "@/shared/catalog";

/** One size of a product as search engines and merchant feeds see it. */
export interface SizeOffer {
  readonly sizeId: string;
  readonly label: string;
  readonly dims: string;
  /** Before any discount: the size price plus the cheapest active colour. */
  readonly regularCents: number;
  /** What the customer pays today (the pricing engine, live discount applied). */
  readonly priceCents: number;
  readonly onSale: boolean;
  readonly available: boolean;
}

/**
 * Per-size prices from the pricing engine, the single source of truth: the cheapest colour is the
 * one the "From" price and the configurator's default use. `discountPct` on the DTO is already only
 * the live discount (an ended discount is null).
 */
export function sizeOffers(product: ProductDto): SizeOffer[] {
  const surcharge = product.colours.length > 0 ? Math.min(...product.colours.map((c) => c.surchargeCents)) : 0;
  return product.sizes.map((size) => {
    const regular = unitPrice(size.priceCents, surcharge, null).price;
    const price = unitPrice(size.priceCents, surcharge, product.discountPct).price;
    return {
      sizeId: size.id, label: size.label, dims: sizeDims(size),
      regularCents: regular, priceCents: price, onSale: price < regular, available: product.available && !product.stock?.soldOut,
    };
  });
}
