import "server-only";
import { DrizzleReviewProductSource } from "./infra/drizzle-review-product.source";
import type { CacheInvalidator } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { PublicAssetUrls } from "@/server/lib/public-asset-url";
import { CatalogPublicService } from "./catalog-public.service";
import { CatalogWrites, SlugHistory } from "./catalog-writes";
import { CategoryAdminService } from "./category-admin.service";
import { DrizzleCatalogReadRepository } from "./infra/drizzle-catalog-read.repository";
import { DrizzleCategoryRepository } from "./infra/drizzle-category.repository";
import { DrizzleOptionUsage } from "./infra/drizzle-option-usage.repository";
import { DrizzleCheckoutCatalogSource } from "./infra/drizzle-checkout-catalog.source";
import { DrizzleProductPriceSource } from "./infra/drizzle-product-price.source";
import { DrizzleProductRepository } from "./infra/drizzle-product.repository";
import { DrizzleProductStock } from "./infra/drizzle-product-stock";
import { DrizzleSlugRedirectRepository } from "./infra/drizzle-slug-redirect.repository";
import type { CatalogImageSource, StaffGuard, StoreOptionsSource } from "./ports";
import { ProductAdminService } from "./product-admin.service";
import { ProductLinksService } from "./product-links.service";
import { ProductWriter } from "./product-writer";

// Public surface of the catalog module (prompt 04). Other code imports only from here.
export { CatalogPublicService, type CategoryLookup, type ListProductsQuery, type ProductLookup } from "./catalog-public.service";
export { CategoryAdminService } from "./category-admin.service";
export { ProductAdminService } from "./product-admin.service";
export { ProductLinksService } from "./product-links.service";
export { categoryChange, productChange } from "./domain/cache-changes";
export type { CatalogImageSource, CatalogUpload } from "./ports";

export interface CatalogServices {
  readonly public: CatalogPublicService;
  readonly categories: CategoryAdminService;
  readonly products: ProductAdminService;
  readonly productLinks: ProductLinksService;
  /** The settings module's `OptionUsage` port (which products use a size or colour). */
  readonly optionUsage: DrizzleOptionUsage;
  /** The pricing module's `CatalogPriceSource` port (current prices for quotes). */
  readonly prices: DrizzleProductPriceSource;
  /** The checkout module's `CheckoutCatalog` port (snapshots for new orders). */
  readonly forCheckout: DrizzleCheckoutCatalogSource;
  /** The checkout and orders modules' stock ports (wall art quantities). */
  readonly stock: DrizzleProductStock;
  /** Implements the reviews module's `ReviewProducts` port. */
  readonly forReviews: DrizzleReviewProductSource;
}

export interface CatalogModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly cache: CacheInvalidator;
  readonly assets: PublicAssetUrls;
  readonly guard: StaffGuard;
  /** From the settings module. */
  readonly storeOptions: StoreOptionsSource;
  /** From the uploads module. */
  readonly images: CatalogImageSource;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createCatalogModule(deps: CatalogModuleDeps): CatalogServices {
  const products = new DrizzleProductRepository();
  const { images } = deps;
  const writes = new CatalogWrites(deps);
  const slugs = new SlugHistory(extendDeps(deps, { redirects: new DrizzleSlugRedirectRepository() }));
  const writer = new ProductWriter(extendDeps(deps, { products, images, slugs }));
  return {
    public: new CatalogPublicService(extendDeps(deps, { reads: new DrizzleCatalogReadRepository() })),
    categories: new CategoryAdminService(extendDeps(deps, { writes, slugs, images, categories: new DrizzleCategoryRepository() })),
    products: new ProductAdminService(extendDeps(deps, { writes, writer, products, images })),
    productLinks: new ProductLinksService(extendDeps(deps, { writes, writer, products })),
    optionUsage: new DrizzleOptionUsage(),
    prices: new DrizzleProductPriceSource(),
    forCheckout: new DrizzleCheckoutCatalogSource(),
    stock: new DrizzleProductStock(),
    forReviews: new DrizzleReviewProductSource(),
  };
}
