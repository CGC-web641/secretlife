import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { CategoryType, ProductKind, ProductStatus, StoreOptionsDto, TextField } from "@/shared/catalog";

export interface ImageRef {
  readonly key: string;
  readonly alt: string;
}

export interface CategoryRecord {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly type: CategoryType;
  readonly description: string;
  readonly intro: string | null;
  readonly outro: string | null;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly imageKey: string | null;
  readonly visible: boolean;
  readonly featured: boolean;
  readonly sort: number;
}

export interface ProductRecord {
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
  readonly discountEndsAt: Date | null;
  readonly stockQuantity: number | null;
  readonly soldOut: boolean;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly sort: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** One active product as lists need it (the public read model). */
export interface ProductCardRecord {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly kind: ProductKind;
  readonly photoSlots: number;
  readonly isNew: boolean;
  readonly discountPct: number | null;
  readonly discountEndsAt: Date | null;
  readonly soldOut: boolean;
  readonly sort: number;
  readonly createdAt: Date;
  /** First two images, in order. */
  readonly images: readonly ImageRef[];
  /** Visible categories only. */
  readonly categoryIds: readonly string[];
  /**
   * Lowest price among the sizes it can be bought in, with that size's cheapest frame type when it
   * offers any; null when none can be bought (not purchasable).
   */
  readonly fromPriceCents: number | null;
  /** Cheapest active colour surcharge; null when no colour is active. */
  readonly minSurchargeCents: number | null;
}

export interface ProductDetailRecord {
  readonly images: readonly ImageRef[];
  readonly categories: readonly { readonly id: string; readonly slug: string; readonly name: string }[];
  readonly sizes: readonly { readonly id: string; readonly label: string; readonly widthIn: number; readonly heightIn: number; readonly priceCents: number }[];
  readonly colours: readonly { readonly id: string; readonly name: string; readonly hex: string; readonly surchargeCents: number }[];
  /** Active linked frame types with every size price they have (the service applies `offeredFrameTypes`). */
  readonly frameTypes: readonly { readonly id: string; readonly name: string; readonly description: string; readonly prices: readonly { readonly sizeId: string; readonly priceCents: number }[] }[];
}

export type SlugEntity = "product" | "category";

/** Public reads. Joins the option tables read-only (ADR 0009). */
export interface CatalogReadRepository {
  listVisibleCategories(db: DbOrTx): Promise<CategoryRecord[]>;
  findCategoryBySlug(db: DbOrTx, slug: string): Promise<CategoryRecord | null>;
  activeProductCards(db: DbOrTx): Promise<ProductCardRecord[]>;
  findProductBySlug(db: DbOrTx, slug: string): Promise<ProductRecord | null>;
  productDetail(db: DbOrTx, productId: string): Promise<ProductDetailRecord>;
  firstVisibleCategorySlug(db: DbOrTx, productId: string): Promise<string | null>;
  /** Visible categories' slugs with their last change (the sitemap's lastModified). */
  visibleCategoryDates(db: DbOrTx): Promise<{ readonly slug: string; readonly updatedAt: Date }[]>;
  findRedirect(db: DbOrTx, entity: SlugEntity, oldSlug: string): Promise<string | null>;
}

export interface CategoryRepository {
  listWithCounts(db: DbOrTx): Promise<(CategoryRecord & { readonly productCount: number })[]>;
  find(db: DbOrTx, id: string): Promise<CategoryRecord | null>;
  /** Another category already has this slug. */
  slugTaken(db: DbOrTx, slug: string, exceptId: string | null): Promise<boolean>;
  nextSort(tx: Tx): Promise<number>;
  save(tx: Tx, record: CategoryRecord, now: Date): Promise<void>;
  setSorts(tx: Tx, ids: readonly string[], now: Date): Promise<void>;
  allIds(tx: Tx): Promise<string[]>;
  countProducts(db: DbOrTx, id: string): Promise<number>;
  delete(tx: Tx, id: string): Promise<void>;
}

export interface ProductLinks {
  readonly categoryIds: readonly string[];
  readonly sizes: readonly { readonly sizeId: string; readonly priceCents: number }[];
  readonly colourIds: readonly string[];
  readonly frameTypeIds: readonly string[];
  readonly images: readonly { readonly uploadId: string; readonly alt: string; readonly key: string }[];
}

export interface ProductRepository {
  listAll(db: DbOrTx): Promise<(ProductRecord & ProductLinks)[]>;
  find(tx: Tx, id: string): Promise<ProductRecord | null>;
  slugTaken(db: DbOrTx, slug: string, exceptId: string | null): Promise<boolean>;
  nextSort(tx: Tx): Promise<number>;
  save(tx: Tx, record: ProductRecord): Promise<void>;
  links(db: DbOrTx, productId: string): Promise<ProductLinks>;
  /** Slugs of every category the product is in (visible or not), for revalidation. */
  categorySlugs(db: DbOrTx, productId: string): Promise<string[]>;
  /** Each returns false when an id doesn't exist (foreign key), leaving the transaction usable. */
  replaceCategories(tx: Tx, productId: string, categoryIds: readonly string[]): Promise<boolean>;
  replaceSizes(tx: Tx, productId: string, sizes: ProductLinks["sizes"]): Promise<boolean>;
  replaceColours(tx: Tx, productId: string, colourIds: readonly string[]): Promise<boolean>;
  replaceFrameTypes(tx: Tx, productId: string, frameTypeIds: readonly string[]): Promise<boolean>;
  replaceImages(tx: Tx, productId: string, images: readonly { readonly id: string; readonly uploadId: string; readonly alt: string }[]): Promise<boolean>;
}

export interface SlugRedirectRepository {
  /** Removes the redirect that starts at `slug` (the slug is live again). */
  deleteFrom(tx: Tx, entity: SlugEntity, slug: string): Promise<void>;
  /** Points every redirect that ends at `from` to `to` (collapses chains to one hop). */
  retarget(tx: Tx, entity: SlugEntity, from: string, to: string): Promise<void>;
  upsert(tx: Tx, redirect: { readonly id: string; readonly entity: SlugEntity; readonly oldSlug: string; readonly newSlug: string; readonly now: Date }): Promise<void>;
}

export interface CatalogUpload {
  readonly id: string;
  readonly key: string;
  readonly purpose: string;
  readonly status: string;
  readonly originalName: string | null;
}

const CATALOG_IMAGE_PURPOSES: ReadonlySet<string> = new Set(["product_image", "category_image"]);

/** What the image library offers, so also what products and category covers accept (never customer photos). */
export const isUsableCatalogImage = (upload: CatalogUpload | undefined): upload is CatalogUpload =>
  upload !== undefined && upload.status === "verified" && CATALOG_IMAGE_PURPOSES.has(upload.purpose);

/** Catalogue images, read-only. Implemented by the uploads module, which owns the uploads table. */
export interface CatalogImageSource {
  findMany(db: DbOrTx, ids: readonly string[]): Promise<CatalogUpload[]>;
  /** Verified product and category images, newest first. */
  library(db: DbOrTx, limit: number): Promise<CatalogUpload[]>;
}

/** Staff authorization (the auth module's AdminGuard satisfies it). */
export interface StaffGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<unknown>;
}

/** Active options for the configurator and checkout, from the settings module. */
export interface StoreOptionsSource {
  getStoreOptions(): Promise<StoreOptionsDto>;
}
