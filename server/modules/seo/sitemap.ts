import "server-only";

import type { ProductDto, SpecialCollection } from "@/shared/catalog";
import { SPECIAL_COLLECTIONS } from "@/shared/catalog";
import { absoluteUrl } from "./domain/text";

// The XML sitemap (prompt 14). Only what the shop publishes: active products (the catalog service
// already leaves drafts and archived ones out), visible categories, the built-in collections and the
// approved information pages. Never admin, account, checkout, order or proof URLs.

export interface SitemapEntry {
  readonly url: string;
  readonly lastModified?: string;
  readonly changeFrequency?: "daily" | "weekly" | "monthly";
  readonly priority?: number;
  readonly images?: string[];
}

export interface SitemapInput {
  readonly origin: string;
  readonly products: readonly ProductDto[];
  readonly categories: readonly { readonly slug: string; readonly updatedAt: string }[];
  /** Information page slugs that are approved for the index (no drafts). */
  readonly infoPages: readonly string[];
}

/** Which products each built-in collection shows (mirrors the catalog's filters on live DTOs). */
const IN_SPECIAL: Record<SpecialCollection, (p: ProductDto) => boolean> = {
  "new-arrivals": (p) => p.isNew,
  "special-offers": (p) => p.discountPct !== null,
  personalised: (p) => p.kind === "personalised",
  "wall-art": (p) => p.kind === "wall_art",
};

/** The newest of the given ISO timestamps, or undefined when there are none. */
export function latest(dates: readonly string[]): string | undefined {
  return dates.reduce<string | undefined>((max, d) => (max === undefined || d > max ? d : max), undefined);
}

const withDate = (lastModified: string | undefined) => (lastModified === undefined ? {} : { lastModified });

export function buildSitemap(input: SitemapInput): SitemapEntry[] {
  const { origin, products } = input;
  const dateOf = (list: readonly ProductDto[]) => latest(list.map((p) => p.updatedAt));
  const categorySlugs = new Set(input.categories.map((c) => c.slug));
  const categories = input.categories.map((c): SitemapEntry => {
    const inCategory = products.filter((p) => p.categories.some((pc) => pc.slug === c.slug));
    return { url: absoluteUrl(origin, `/collections/${c.slug}`), ...withDate(latest([c.updatedAt, ...inCategory.map((p) => p.updatedAt)])), changeFrequency: "weekly", priority: 0.8 };
  });
  // A category with the same slug as a built-in collection replaces it (the collection page does too).
  const specials = SPECIAL_COLLECTIONS.filter((s) => !categorySlugs.has(s)).map((s): SitemapEntry => ({
    url: absoluteUrl(origin, `/collections/${s}`), ...withDate(dateOf(products.filter(IN_SPECIAL[s]))), changeFrequency: "daily", priority: 0.8,
  }));
  return [
    { url: absoluteUrl(origin, "/"), ...withDate(latest([...products.map((p) => p.updatedAt), ...input.categories.map((c) => c.updatedAt)])), changeFrequency: "daily", priority: 1 },
    ...specials,
    ...categories,
    ...products.map((p): SitemapEntry => ({
      url: absoluteUrl(origin, `/products/${p.slug}`),
      lastModified: p.updatedAt,
      changeFrequency: "weekly",
      priority: 0.7,
      images: p.images.map((i) => absoluteUrl(origin, i.url)),
    })),
    // Information pages are static copy in the code: no lastModified rather than a made-up one.
    ...input.infoPages.map((slug): SitemapEntry => ({ url: absoluteUrl(origin, `/pages/${slug}`), changeFrequency: "monthly", priority: 0.4 })),
  ];
}
