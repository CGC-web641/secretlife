import "server-only";

import type { DbOrTx } from "@/server/db/client";
import type { ProductDto, StoreOptionsDto } from "@/shared/catalog";
import type { ShopIdentity } from "./jsonld";

/** What the seo module reads from the catalog module (its public service). */
export interface SeoCatalog {
  listPublishedProducts(): Promise<ProductDto[]>;
  listCategoryDates(): Promise<{ readonly slug: string; readonly updatedAt: string }[]>;
  getStoreOptions(): Promise<StoreOptionsDto>;
}

/** The shop identity from the settings module. */
export interface SeoSettingsSource {
  forSeo(db: DbOrTx): Promise<ShopIdentity>;
}
