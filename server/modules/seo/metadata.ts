import "server-only";

import type { Metadata } from "next";
import type { CategoryDto, ProductDto } from "@/shared/catalog";
import { cleanPath, squish, truncateWords } from "./domain/text";

// Per-page metadata (prompt 14). The owner's SEO fields win; otherwise fallbacks built from the
// page's own copy, kept inside the lengths search results show.
// TODO(seo-guide): docs/SEO_GUIDELINES.md §4.1 is not in the repo; the limits below are the
// common ones (≈60-character titles, ≈155-character descriptions). Check them against the guide.

export const BRAND = "Secret Life";
/** The root layout's title template appends this to every page title. */
export const TITLE_SUFFIX = ` | ${BRAND}`;
export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 155;

export interface PageSeo {
  /** The page's own title, without the brand suffix. */
  readonly title: string;
  readonly description: string;
  /** Site path; any query string or fragment is dropped from the canonical. */
  readonly path: string;
  readonly noindex?: boolean;
  readonly type?: "website" | "article";
}

/**
 * The title as rendered: "Name | Secret Life" when that fits in TITLE_MAX, otherwise the page
 * title alone (absolute), shortened on a word boundary. Search engines cut longer titles anyway,
 * and the page's own words matter more than the brand.
 */
function titleFor(title: string): Metadata["title"] {
  const clean = squish(title);
  if (clean.length + TITLE_SUFFIX.length <= TITLE_MAX) return clean;
  return { absolute: truncateWords(clean, TITLE_MAX) };
}

/**
 * Builds a page's metadata: title, description, clean canonical, Open Graph and Twitter text, and
 * `noindex, follow` when asked. Share images come from the route's `opengraph-image` file.
 */
export function buildMetadata(page: PageSeo): Metadata {
  const title = titleFor(page.title);
  const description = truncateWords(page.description, DESCRIPTION_MAX);
  const canonical = cleanPath(page.path);
  const shareTitle = squish(page.title);
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title: shareTitle, description, url: canonical, type: page.type ?? "website", siteName: BRAND, locale: "en_LK" },
    twitter: { card: "summary_large_image", title: shareTitle, description },
    ...(page.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

export function homeMeta(): Metadata {
  return {
    ...buildMetadata({
      title: "Personalised Photo Frames & Wall Art in Sri Lanka",
      description: "Turn your birthday, anniversary, graduation and wedding photos into beautifully edited, printed and framed keepsakes. Personalised photo frames and wall art with island-wide delivery in Sri Lanka.",
      path: "/",
    }),
    // The home page carries the brand first (the template would repeat it).
    title: { absolute: "Secret Life | Personalised Photo Frames & Wall Art in Sri Lanka" },
  };
}

/** A collection page: a category's SEO fields, or its name and description. */
export function collectionMeta(view: { readonly slug: string; readonly name: string; readonly description: string; readonly category: CategoryDto | null }): Metadata {
  return buildMetadata({
    title: view.category?.seoTitle ?? `${view.name}: Photo Frames & Gifts in Sri Lanka`,
    description: view.category?.seoDescription ?? (view.category?.intro ? `${view.description} ${view.category.intro}` : view.description),
    path: `/collections/${view.slug}`,
  });
}

/** A product page: the product's SEO fields, or its name with what it is and its description. */
export function productMeta(product: ProductDto): Metadata {
  const fallback = product.kind === "personalised" ? `${product.name}: Custom Photo Frame` : `${product.name}: Framed Wall Art`;
  return buildMetadata({
    title: product.seoTitle ?? fallback,
    description: product.seoDescription ?? product.description,
    path: `/products/${product.slug}`,
  });
}

/** An information page. Draft legal pages stay out of the index until the owner approves them. */
export function pageMeta(page: { readonly slug: string; readonly title: string; readonly description: string; readonly draft?: boolean }): Metadata {
  return buildMetadata({ title: page.title, description: page.description, path: `/pages/${page.slug}`, type: "article", noindex: page.draft === true });
}

/** The search page lists the same products as the collections, so it stays out of the index (SEO guide §2). */
export function searchMeta(): Metadata {
  return buildMetadata({ title: "Search", description: "Search every Secret Life photo frame and wall art print by name.", path: "/search", noindex: true });
}

/** Private pages (account, checkout, proofs, sign-in): never indexed, no canonical. */
export function privateMeta(title: string): Metadata {
  return { title: squish(title), robots: { index: false, follow: false } };
}
