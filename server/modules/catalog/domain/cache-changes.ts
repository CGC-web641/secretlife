import "server-only";
import type { CacheInvalidation } from "@/server/adapters/cache/types";

/** Built-in collection pages every product can appear on. */
const SPECIAL_PATHS = ["/collections/personalised", "/collections/new-arrivals", "/collections/special-offers", "/collections/wall-art"];
const SITE_WIDE = ["/", "/sitemap.xml"];

const unique = (values: readonly string[]): string[] => [...new Set(values)];

/** What to purge after a product write: its page (old and new slug), its collections, the home page and the sitemap. */
export function productChange(productSlugs: readonly string[], categorySlugs: readonly string[]): CacheInvalidation {
  return {
    tags: unique(["catalog", ...productSlugs.map((s) => `product:${s}`), ...categorySlugs.map((s) => `category:${s}`)]),
    paths: unique([...SITE_WIDE, ...productSlugs.map((s) => `/products/${s}`), ...categorySlugs.map((s) => `/collections/${s}`), ...SPECIAL_PATHS]),
  };
}

/**
 * What to purge after a category write: its collection page (old and new slug), Personalised (it
 * lists every visible occasion's products, so a renamed, hidden or retyped category changes it),
 * the home page and the sitemap.
 */
export function categoryChange(categorySlugs: readonly string[]): CacheInvalidation {
  return {
    tags: unique(["catalog", ...categorySlugs.map((s) => `category:${s}`)]),
    paths: unique([...SITE_WIDE, "/collections/personalised", ...categorySlugs.map((s) => `/collections/${s}`)]),
  };
}
