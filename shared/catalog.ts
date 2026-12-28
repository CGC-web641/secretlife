// Catalogue shapes the storefront and the admin panel receive from the catalog and settings
// services (prompt 04). Client-safe: plain JSON (dates are ISO strings), money in integer cents.

export type ProductKind = "personalised" | "wall_art";
export type ProductStatus = "active" | "draft" | "archived";
/** The two main categories. `collection` is Wall Art: the stored name predates it (ADR 0032). */
export const CATEGORY_TYPES = ["occasion", "collection"] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];
export const CATEGORY_LABELS: Record<CategoryType, string> = { occasion: "Occasion", collection: "Wall Art" };
/** The main category a product belongs to follows from what it is. */
export const CATEGORY_OF_KIND: Record<ProductKind, CategoryType> = { personalised: "occasion", wall_art: "collection" };

export const TEXT_FIELDS = ["names", "date", "message", "title"] as const;
export type TextField = (typeof TEXT_FIELDS)[number];
export const TEXT_FIELD_SHORT: Record<TextField, string> = { names: "Names", date: "Date", message: "Message", title: "Title" };
export const TEXT_FIELD_LABELS: Record<TextField, string> = {
  names: "Name(s) to print",
  date: "Special date",
  message: "Short message / quote",
  title: "Title (e.g. Happy 25th)",
};

/** Built-in collections that are filters, not categories. */
export const SPECIAL_COLLECTIONS = ["new-arrivals", "special-offers", "personalised", "wall-art"] as const;
export type SpecialCollection = (typeof SPECIAL_COLLECTIONS)[number];

export const PRODUCT_SORTS = ["featured", "price_asc", "price_desc", "newest"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export interface ImageDto {
  readonly url: string;
  readonly alt: string;
}

export interface FrameSizeDto {
  readonly id: string;
  readonly label: string;
  readonly widthIn: number;
  readonly heightIn: number;
  readonly basePriceCents: number;
}

export interface FrameColourDto {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
  readonly surchargeCents: number;
}

/** A frame type's price at one size (added to the size price). A size without one doesn't offer the type. */
export interface FrameTypePriceDto {
  readonly sizeId: string;
  readonly priceCents: number;
}

/** Mats, glass, wood…: the customer picks one when the product offers any. */
export interface FrameTypeDto {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly prices: readonly FrameTypePriceDto[];
}

export interface AddOnDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number;
}

export interface DeliverySettingsDto {
  readonly feeCents: number;
  readonly freeThresholdCents: number;
}

/** Active options for the configurator and checkout (`getStoreOptions`). */
export interface StoreOptionsDto {
  readonly sizes: readonly FrameSizeDto[];
  readonly colours: readonly FrameColourDto[];
  readonly frameTypes: readonly FrameTypeDto[];
  readonly addOns: readonly AddOnDto[];
  readonly delivery: DeliverySettingsDto;
}

export interface CategoryDto {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly type: CategoryType;
  readonly description: string;
  readonly intro: string | null;
  readonly outro: string | null;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly imageUrl: string | null;
  readonly featured: boolean;
}

/** Wall art availability, as the owner set it. A sold-out product never says how many were entered. */
export interface StockDto {
  readonly soldOut: boolean;
  /** Pieces available; null when sold out or not entered. */
  readonly quantity: number | null;
}

/** What a product card needs. Only purchasable products (an active size) appear in lists. */
export interface ProductCardDto {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly kind: ProductKind;
  /** The first two images (the second shows on hover). */
  readonly images: readonly ImageDto[];
  readonly photoSlots: number;
  readonly isNew: boolean;
  /** Only while the discount runs (no end date, or an end date in the future). */
  readonly discountPct: number | null;
  /** Cheapest active size (with its cheapest frame type, when the product offers any) plus cheapest active colour surcharge, before the discount. */
  readonly fromPriceCents: number;
  /** The same "From" price after the live discount (pricing engine). Equals `fromPriceCents` without one. */
  readonly fromSaleCents: number;
  readonly soldOut: boolean;
  readonly categoryIds: readonly string[];
  readonly createdAt: string;
}

export interface ProductSizeDto {
  readonly id: string;
  readonly label: string;
  readonly widthIn: number;
  readonly heightIn: number;
  readonly priceCents: number;
}

export interface ProductDto {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly kind: ProductKind;
  readonly description: string;
  readonly included: readonly string[];
  readonly photoSlots: number;
  readonly textFields: readonly TextField[];
  readonly isNew: boolean;
  readonly discountPct: number | null;
  readonly discountEndsAt: string | null;
  readonly images: readonly ImageDto[];
  readonly categories: readonly { readonly id: string; readonly slug: string; readonly name: string }[];
  /** Active sizes only, in the shop's size order. */
  readonly sizes: readonly ProductSizeDto[];
  readonly colours: readonly FrameColourDto[];
  /**
   * Active frame types the product offers, with prices for its active sizes only. Empty: the product
   * has no frame type choice. Otherwise the customer must pick one that has a price at the chosen size.
   */
  readonly frameTypes: readonly FrameTypeDto[];
  /** False when every size is inactive: the page still renders, without "Add to cart". */
  readonly available: boolean;
  /** Null for personalised frames, which are made to order. Sold out still allows the cart, not checkout. */
  readonly stock: StockDto | null;
  /** Lowest and highest unit price after the discount (pricing engine); null when not purchasable. */
  readonly priceRange: { readonly lowCents: number; readonly highCents: number } | null;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly updatedAt: string;
}

/**
 * The frame types a product really offers: of its active, linked types, those with a price at one
 * of its active sizes, each trimmed to those sizes. Empty means the product has no frame type
 * choice; otherwise one must be picked. The catalogue, pricing and checkout all use this rule.
 */
export function offeredFrameTypes<T extends { readonly prices: readonly FrameTypePriceDto[] }>(activeSizeIds: readonly string[], frameTypes: readonly T[]): T[] {
  const sizes = new Set(activeSizeIds);
  return frameTypes.map((t) => ({ ...t, prices: t.prices.filter((p) => sizes.has(p.sizeId)) })).filter((t) => t.prices.length > 0);
}

/**
 * The cheapest and dearest frame type at a size: { min: 0, max: 0 } when the product offers no frame
 * types, null when it offers some but none comes in this size (the size can't be bought).
 */
export function frameTypeRangeAt(frameTypes: readonly { readonly prices: readonly FrameTypePriceDto[] }[], sizeId: string): { readonly min: number; readonly max: number } | null {
  if (frameTypes.length === 0) return { min: 0, max: 0 };
  const prices = frameTypes.flatMap((t) => t.prices.filter((p) => p.sizeId === sizeId).map((p) => p.priceCents));
  return prices.length === 0 ? null : { min: Math.min(...prices), max: Math.max(...prices) };
}

/** "12 × 16 in", trimming trailing zeros ("8.3 × 11.7 in"). */
export function sizeDims(size: { readonly widthIn: number; readonly heightIn: number }): string {
  return `${size.widthIn} × ${size.heightIn} in`;
}

/* ------------------------------ Admin panel shapes ------------------------------ */

export interface AdminFrameSizeDto extends FrameSizeDto {
  readonly active: boolean;
}
export interface AdminFrameColourDto extends FrameColourDto {
  readonly active: boolean;
}
export interface AdminFrameTypeDto extends FrameTypeDto {
  readonly active: boolean;
}
export interface AdminAddOnDto extends AddOnDto {
  readonly active: boolean;
}

/** Every option, active or not, for "Sizes & Frames" and the product form. */
export interface AdminOptionsDto {
  readonly sizes: readonly AdminFrameSizeDto[];
  readonly colours: readonly AdminFrameColourDto[];
  readonly frameTypes: readonly AdminFrameTypeDto[];
  readonly addOns: readonly AdminAddOnDto[];
  readonly delivery: DeliverySettingsDto;
}

/** Products an option change touches (deactivating a size or colour that active products use). */
export interface AffectedProductDto {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface OptionSaveResultDto {
  readonly id: string;
  /** Non-empty when the change hides this option from active products: a warning, not an error. */
  readonly affectedProducts: readonly AffectedProductDto[];
}

export interface AdminCategoryDto extends CategoryDto {
  readonly visible: boolean;
  readonly sort: number;
  readonly productCount: number;
}

export interface AdminImageDto {
  readonly uploadId: string;
  readonly url: string;
  readonly alt: string;
}

export interface AdminProductDto {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly kind: ProductKind;
  readonly status: ProductStatus;
  readonly description: string;
  readonly included: readonly string[];
  readonly photoSlots: number;
  readonly textFields: readonly TextField[];
  readonly isNew: boolean;
  readonly discountPct: number | null;
  readonly discountEndsAt: string | null;
  readonly stockQuantity: number | null;
  readonly soldOut: boolean;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly categoryIds: readonly string[];
  /** Every linked size (active or not) with this product's price. */
  readonly sizes: readonly { readonly sizeId: string; readonly priceCents: number }[];
  readonly colourIds: readonly string[];
  readonly frameTypeIds: readonly string[];
  readonly images: readonly AdminImageDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** A verified catalogue image the owner can attach to products or use as a cover. */
export interface ImageLibraryItemDto {
  readonly uploadId: string;
  readonly url: string;
  readonly name: string;
}

/** What the product form's save returns. */
export interface ProductSaveResultDto {
  readonly id: string;
  readonly slug: string;
  readonly status: ProductStatus;
  /** Set when the slug changed on a live product and a 308 redirect now points old → new. */
  readonly redirectedFrom: string | null;
}

/** Storefront copy for the built-in collections (prompt 04: they filter, they aren't categories). */
export const SPECIAL_COLLECTION_COPY: Record<SpecialCollection, { readonly name: string; readonly description: string }> = {
  personalised: { name: "Personalised Photo Frames", description: "Upload your photos — we edit, print and frame them for you." },
  "new-arrivals": { name: "New Arrivals", description: "The latest frames and prints from Secret Life." },
  "special-offers": { name: "Special Offers", description: "Limited-time prices on selected frames and wall art." },
  "wall-art": { name: "Wall Art", description: "Ready-made prints to style your walls." },
};

/** How many of the newest products the home page shows: two rows of four at most. */
export const HOME_NEW_ARRIVALS = 8;

/**
 * Cards per row (from tablet up) so a short last row never looks stranded: 5 and 6 sit three
 * across (3 + 2, 3 + 3), everything else four across (7 = 4 + 3, 8 = 4 + 4, 1–4 on one row).
 */
export function balancedColumns(count: number): 3 | 4 {
  return count === 5 || count === 6 ? 3 : 4;
}
