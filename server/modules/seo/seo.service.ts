import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { DeliverySettingsDto, ProductDto } from "@/shared/catalog";
import type { ShopIdentity } from "./jsonld";
import type { SeoCatalog, SeoSettingsSource } from "./ports";

export interface SeoServiceDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly catalog: SeoCatalog;
  readonly settings: SeoSettingsSource;
}

/** The public data behind the sitemap, the product feed and structured data. Anonymous reads only. */
export class SeoService {
  constructor(private readonly d: SeoServiceDeps) {}

  /** Active products (full DTOs) and visible categories with their last change. */
  async sitemapData(): Promise<{ readonly products: ProductDto[]; readonly categories: { readonly slug: string; readonly updatedAt: string }[] }> {
    const [products, categories] = await Promise.all([this.d.catalog.listPublishedProducts(), this.d.catalog.listCategoryDates()]);
    return { products, categories };
  }

  /** Everything the merchant feed needs, with the time it was built (injected clock). */
  async feedData(): Promise<{ readonly products: ProductDto[]; readonly delivery: DeliverySettingsDto; readonly shopName: string; readonly now: Date }> {
    const [products, options, shop] = await Promise.all([this.d.catalog.listPublishedProducts(), this.d.catalog.getStoreOptions(), this.shop()]);
    return { products, delivery: options.delivery, shopName: shop.shopName, now: this.d.clock.now() };
  }

  /** Shop name, contact and social profiles (Organization JSON-LD). */
  shop(): Promise<ShopIdentity> {
    return this.d.settings.forSeo(this.d.db);
  }
}
