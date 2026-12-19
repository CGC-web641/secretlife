import "server-only";
import { SeoService, type SeoServiceDeps } from "./seo.service";

// Public surface of the seo module (prompt 14). Pure builders for metadata, structured data, the
// sitemap, robots.txt and the product feed, plus the service that reads their data.
export { absoluteUrl, cleanPath, truncateWords } from "./domain/text";
export { feedPrice, FEED_CONTENT_TYPE, productFeedXml, type FeedInput } from "./feed";
export {
  breadcrumbJsonLd, collectionJsonLd, faqJsonLd, organizationGraph, productJsonLd, returnPolicy, type Crumb, type Faq, type ShopIdentity,
} from "./jsonld";
export { BRAND, buildMetadata, collectionMeta, DESCRIPTION_MAX, homeMeta, pageMeta, privateMeta, productMeta, searchMeta, TITLE_MAX, type PageSeo } from "./metadata";
export { sizeOffers, type SizeOffer } from "./offers";
export { DISALLOWED_IN_PRODUCTION, robotsFor, type AppEnv, type RobotsRules } from "./robots";
export { buildSitemap, type SitemapEntry, type SitemapInput } from "./sitemap";
export { SeoService } from "./seo.service";
export type { SeoCatalog, SeoSettingsSource } from "./ports";

export interface SeoServices {
  readonly data: SeoService;
}

/** Wiring for the composition root. */
export function createSeoModule(deps: SeoServiceDeps): SeoServices {
  return { data: new SeoService(deps) };
}
