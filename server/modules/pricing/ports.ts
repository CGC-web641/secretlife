import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { ProductKind, ProductStatus } from "@/shared/catalog";

/** A product's current prices: every size, colour and frame type it offers, active or not. */
export interface ProductPriceRecord {
  readonly id: string;
  readonly kind: ProductKind;
  readonly status: ProductStatus;
  readonly discountPct: number | null;
  readonly discountEndsAt: Date | null;
  readonly sizes: readonly { readonly sizeId: string; readonly priceCents: number; readonly active: boolean }[];
  readonly colours: readonly { readonly colourId: string; readonly surchargeCents: number; readonly active: boolean }[];
  /** Linked frame types with every size price they have. */
  readonly frameTypes: readonly { readonly frameTypeId: string; readonly active: boolean; readonly prices: readonly { readonly sizeId: string; readonly priceCents: number }[] }[];
}

/**
 * Catalogue prices. Implemented by the catalog module (it owns the product tables) and handed in
 * by the composition root. Reads through the given handle, so a caller's transaction sees one snapshot.
 */
export interface CatalogPriceSource {
  priceData(db: DbOrTx, productIds: readonly string[]): Promise<ProductPriceRecord[]>;
}

export interface CheckoutPricingRecord {
  /** Active add-ons only. */
  readonly addOns: readonly { readonly id: string; readonly code: string; readonly name: string; readonly priceCents: number }[];
  readonly delivery: { readonly feeCents: number; readonly freeThresholdCents: number };
}

/** Add-ons and delivery settings. Implemented by the settings module. */
export interface CheckoutPricingSource {
  checkoutPricing(db: DbOrTx): Promise<CheckoutPricingRecord>;
}
