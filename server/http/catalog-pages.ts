import "server-only";
import { unstable_cache } from "next/cache";
import { notFound, permanentRedirect } from "next/navigation";
import { createPublicContainer, type Container } from "@/server/container";
import { NotFoundError } from "@/server/lib/errors";
import { SlugSchema } from "@/shared/schemas/catalog";
import type { CampaignKind } from "@/shared/schemas/marketing";
import { productReviewsTag, REVIEWS_TAG, type ProductReviewsDto } from "@/shared/schemas/reviews";
import { HOME_NEW_ARRIVALS, SPECIAL_COLLECTION_COPY, type CategoryDto, type ImageDto, type ProductCardDto, type ProductDto, type SpecialCollection, type StoreOptionsDto } from "@/shared/catalog";

// Storefront catalogue reads (prompt 04). Every read is anonymous, cached with `unstable_cache`
// under the `catalog` tag (plus `product:<slug>` / `category:<slug>`), and purged by the admin
// writes. The hour-long revalidate also bounds how long an expired discount can still show.

type Catalog = Container["catalog"]["public"];
const REVALIDATE_SECONDS = 3600;

/** A cacheable answer for a slug: found, moved (308) or gone (404). */
export type PageResult<T> =
  | { readonly kind: "found"; readonly value: T }
  | { readonly kind: "redirect"; readonly location: string }
  | { readonly kind: "not_found" };

export interface CollectionView {
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly category: CategoryDto | null;
  readonly products: readonly ProductCardDto[];
}

/** Turns a page result into the response: 404, a permanent (308) redirect, or the value to render. */
export function settle<T>(result: PageResult<T>): T {
  if (result.kind === "redirect") permanentRedirect(result.location);
  if (result.kind === "not_found") notFound();
  return result.value;
}

const NOT_FOUND = { kind: "not_found" } as const;

/**
 * A slug that can't exist (wrong characters or length) is a 404 without a database query or a cache
 * entry, so a bot trying random URLs never reaches Neon (security guide §10.4).
 */
export const isWellFormedSlug = (slug: string): boolean => SlugSchema.safeParse(slug).success;

async function orNotFound<T>(read: () => Promise<PageResult<T>>): Promise<PageResult<T>> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof NotFoundError) return { kind: "not_found" };
    throw error;
  }
}

/** The product page's data: the product (active), or where it moved (renamed or archived). */
export function lookupProduct(catalog: Catalog, slug: string): Promise<PageResult<ProductDto>> {
  if (!isWellFormedSlug(slug)) return Promise.resolve(NOT_FOUND);
  return orNotFound(async () => {
    const found = await catalog.getProductBySlug(slug);
    return "redirect" in found ? { kind: "redirect", location: found.redirect } : { kind: "found", value: found.product };
  });
}

async function specialView(catalog: Catalog, special: SpecialCollection): Promise<PageResult<CollectionView>> {
  // Personalised is every occasion's products, so it lists them all (like Wall Art), not one page.
  const items = special === "personalised" ? await allProducts(catalog, special) : (await catalog.listProducts({ special, limit: 48 })).items;
  return { kind: "found", value: { slug: special, ...SPECIAL_COLLECTION_COPY[special], category: null, products: items } };
}

/**
 * A collection page: the built-in filters (personalised, new arrivals, special offers), then a
 * visible category (or its renamed slug). "wall-art" is the whole main category: it always lists
 * every wall art product, with the words of the owner's category of that slug if there is one.
 */
export function lookupCollection(catalog: Catalog, slug: string): Promise<PageResult<CollectionView>> {
  if (!isWellFormedSlug(slug)) return Promise.resolve(NOT_FOUND);
  return orNotFound(async () => {
    if (slug === "personalised" || slug === "new-arrivals" || slug === "special-offers") return specialView(catalog, slug);
    try {
      const found = await catalog.getCategoryBySlug(slug);
      if ("redirect" in found) return { kind: "redirect", location: found.redirect };
      const { category } = found;
      const products = slug === "wall-art" ? await allProducts(catalog, "wall-art") : found.products;
      return { kind: "found", value: { slug, name: category.name, description: category.description, category, products } };
    } catch (error) {
      if (error instanceof NotFoundError && slug === "wall-art") return specialView(catalog, "wall-art");
      throw error;
    }
  });
}

async function withPublic<T>(read: (container: Container) => Promise<T>): Promise<T> {
  const container = createPublicContainer();
  try {
    return await read(container);
  } finally {
    await container.dispose();
  }
}

const withCatalog = <T>(read: (catalog: Catalog) => Promise<T>): Promise<T> => withPublic((container) => read(container.catalog.public));

/**
 * Bump when a cached DTO changes shape (fields added, renamed or removed). The data cache outlives
 * a deployment (`.next/cache` locally, OpenNext's incremental cache in production), so without a
 * new key the new code would read entries the old code wrote. 2: card `fromSaleCents` and product
 * `priceRange` (prompt 05). 4: the home view's `topOffer`
 * (3 was an unreleased shape of it). 5: the shop identity's `socialLinks` name their network.
 * 6 and 7: the home content's `banners` and `popup`. 8: card `soldOut` and product `stock`.
 */
export const CATALOG_CACHE_VERSION = "8";

/** The data-cache key for a catalogue read: the version first, then the read's own parts. */
export const catalogCacheKey = (key: readonly string[]): string[] => [`v${CATALOG_CACHE_VERSION}`, ...key];

const cached = <T>(key: readonly string[], tags: readonly string[], read: (catalog: Catalog) => Promise<T>): Promise<T> =>
  unstable_cache(() => withCatalog(read), catalogCacheKey(key), { tags: [...tags], revalidate: REVALIDATE_SECONDS })();

export interface HomeView {
  readonly categories: readonly CategoryDto[];
  readonly newArrivals: readonly ProductCardDto[];
  /** The product with the biggest discount running now ("Up to 25% off"), or null when nothing is on offer. */
  readonly topOffer: { readonly discountPct: number; readonly image: ImageDto | null } | null;
}

/** The biggest live discount among these products, with that product's photo. */
export function biggestOffer(products: readonly ProductCardDto[]): HomeView["topOffer"] {
  return products.reduce<HomeView["topOffer"]>(
    (top, p) => (p.discountPct !== null && p.discountPct > (top?.discountPct ?? 0) ? { discountPct: p.discountPct, image: p.images[0] ?? null } : top),
    null,
  );
}

/** Every purchasable product (or every one in a built-in collection), page by page. */
export async function allProducts(catalog: Pick<Catalog, "listProducts">, special?: SpecialCollection): Promise<ProductCardDto[]> {
  const all: ProductCardDto[] = [];
  let cursor: string | undefined;
  do {
    const page = await catalog.listProducts({ special, cursor, limit: 48 });
    all.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return all;
}

/** Products the home page's pop-up shows at most. */
const HIGHLIGHTS = 9;

/** What the pop-up announces: the newest products, or the biggest live discounts first. */
export async function highlights(catalog: Pick<Catalog, "listProducts">, kind: CampaignKind): Promise<ProductCardDto[]> {
  if (kind === "new_arrivals") return (await catalog.listProducts({ special: "new-arrivals", limit: HIGHLIGHTS })).items.slice();
  const offers = await allProducts(catalog, "special-offers");
  return offers.sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0)).slice(0, HIGHLIGHTS);
}

export const catalogPages = {
  home: (): Promise<HomeView> =>
    cached(["catalog", "home"], ["catalog"], async (catalog) => {
      const [categories, arrivals, offers] = await Promise.all([
        catalog.listCategories(),
        catalog.listProducts({ special: "new-arrivals", limit: HOME_NEW_ARRIVALS }),
        allProducts(catalog, "special-offers"),
      ]);
      return { categories, newArrivals: arrivals.items, topOffer: biggestOffer(offers) };
    }),
  highlights: (kind: CampaignKind): Promise<ProductCardDto[]> => cached(["catalog", "highlights", kind], ["catalog"], (catalog) => highlights(catalog, kind)),
  product: async (slug: string): Promise<PageResult<ProductDto>> =>
    !isWellFormedSlug(slug) ? NOT_FOUND : cached(["catalog", "product", slug], ["catalog", `product:${slug}`], (catalog) => lookupProduct(catalog, slug)),
  related: (productId: string): Promise<ProductCardDto[]> =>
    cached(["catalog", "related", productId], ["catalog"], (catalog) => catalog.relatedProducts(productId, 4)),
  collection: async (slug: string): Promise<PageResult<CollectionView>> =>
    !isWellFormedSlug(slug) ? NOT_FOUND : cached(["catalog", "collection", slug], ["catalog", `category:${slug}`], (catalog) => lookupCollection(catalog, slug)),
  /** Every purchasable product in the owner's order (the search page). */
  all: (): Promise<ProductCardDto[]> => cached(["catalog", "all"], ["catalog"], (catalog) => allProducts(catalog)),
  /** Visible categories in the owner's order (the header menu); purged with the `catalog` tag. */
  categories: (): Promise<CategoryDto[]> => cached(["catalog", "categories"], ["catalog"], (catalog) => catalog.listCategories()),
  /** Active product and visible category slugs (prerendering and the sitemap). */
  slugs: (): Promise<{ readonly products: string[]; readonly categories: string[] }> =>
    cached(["catalog", "slugs"], ["catalog"], (catalog) => catalog.listPublicSlugs()),
  /** A product's shown reviews; purged by `reviews:<productId>` (a review written or hidden) and `reviews` (a ban). */
  reviews: (productId: string): Promise<ProductReviewsDto> =>
    unstable_cache(() => withPublic((c) => c.reviews.product.forProduct({ productId })), catalogCacheKey(["reviews", productId]), {
      tags: [REVIEWS_TAG, productReviewsTag(productId)], revalidate: REVALIDATE_SECONDS,
    })(),
  storeOptions: (): Promise<StoreOptionsDto> => cached(["catalog", "store-options"], ["catalog", "store-options"], (catalog) => catalog.getStoreOptions()),
};
