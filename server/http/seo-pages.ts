import "server-only";
import { unstable_cache } from "next/cache";
import { createPublicContainer, type Container } from "@/server/container";
import type { DeliverySettingsDto, ProductDto } from "@/shared/catalog";
import { whatsappLink } from "@/shared/whatsapp";
import { catalogCacheKey } from "./catalog-pages";

// Public SEO reads (prompt 14): the sitemap, the product feed and the shop identity for structured
// data. Cached for an hour under the `catalog` tag (purged by every catalogue write and settings
// save) and, for the shop identity, the `settings` tag.

const REVALIDATE_SECONDS = 3600;
type Seo = Container["seo"]["data"];
type ShopIdentity = Awaited<ReturnType<Seo["shop"]>>;

async function withSeo<T>(read: (seo: Seo) => Promise<T>): Promise<T> {
  const container = createPublicContainer();
  try {
    return await read(container.seo.data);
  } finally {
    await container.dispose();
  }
}

const cached = <T>(key: readonly string[], tags: readonly string[], read: (seo: Seo) => Promise<T>): Promise<T> =>
  unstable_cache(() => withSeo(read), catalogCacheKey(["seo", ...key]), { tags: [...tags], revalidate: REVALIDATE_SECONDS })();

export interface FeedData {
  readonly products: ProductDto[];
  readonly delivery: DeliverySettingsDto;
  readonly shopName: string;
  /** ISO; the cache stores JSON, so the route turns it back into a Date. */
  readonly generatedAt: string;
}

export const seoPages = {
  sitemap: (): Promise<{ readonly products: ProductDto[]; readonly categories: { readonly slug: string; readonly updatedAt: string }[] }> =>
    cached(["sitemap"], ["catalog"], (seo) => seo.sitemapData()),
  feed: (): Promise<FeedData> =>
    cached(["feed"], ["catalog", "settings"], async (seo) => {
      const { now, ...rest } = await seo.feedData();
      return { ...rest, generatedAt: now.toISOString() };
    }),
  shop: (): Promise<ShopIdentity> => cached(["shop"], ["settings"], (seo) => seo.shop()),
};

/** The shop's WhatsApp chat, for the number in the owner's settings. */
export const shopWhatsappUrl = async (): Promise<string> => whatsappLink((await seoPages.shop()).whatsappNumber);
