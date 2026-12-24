import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import { NotFoundError } from "@/server/lib/errors";
import type { PublicAssetUrls } from "@/server/lib/public-asset-url";
import { frameTypeRangeAt, offeredFrameTypes, SPECIAL_COLLECTIONS, type CategoryDto, type ProductCardDto, type ProductDto, type ProductSort, type SpecialCollection, type StoreOptionsDto } from "@/shared/catalog";
import { SlugSchema } from "@/shared/schemas/catalog";
import { fromPrice, unitPrice } from "@/server/modules/pricing";
import { isSoldOut } from "./domain/stock";
import { cardPrices, DEFAULT_LIST_LIMIT, listProducts, liveDiscount, MAX_LIST_LIMIT, type Purchasable } from "./domain/product-listing";
import type { CatalogReadRepository, CategoryRecord, ProductCardRecord, ProductDetailRecord, ProductRecord, StoreOptionsSource } from "./ports";

export interface CatalogPublicDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly reads: CatalogReadRepository;
  readonly assets: PublicAssetUrls;
  readonly storeOptions: StoreOptionsSource;
}

/** A product page: the product, or where its old or archived URL now lives (308). */
export type ProductLookup = { readonly product: ProductDto } | { readonly redirect: string };
export type CategoryLookup = { readonly category: CategoryDto; readonly products: readonly ProductCardDto[] } | { readonly redirect: string };

export interface ListProductsQuery {
  readonly categorySlug?: string | undefined;
  readonly special?: SpecialCollection | undefined;
  readonly sort?: ProductSort | undefined;
  readonly cursor?: string | undefined;
  readonly limit?: number | undefined;
}

/** The quantity stays on the server while the product is sold out. */
function stockOf(p: ProductRecord): ProductDto["stock"] {
  if (p.kind !== "wall_art") return null;
  return isSoldOut(p) ? { soldOut: true, quantity: null } : { soldOut: false, quantity: p.stockQuantity };
}

const isSlug = (slug: string): boolean => SlugSchema.safeParse(slug).success;

/** What the product page offers: frame types per `offeredFrameTypes`, and only the sizes that can be bought with them. */
function offer(detail: ProductDetailRecord): Pick<ProductDto, "sizes" | "colours" | "frameTypes"> {
  const frameTypes = offeredFrameTypes(detail.sizes.map((s) => s.id), detail.frameTypes);
  return { sizes: detail.sizes.filter((s) => frameTypeRangeAt(frameTypes, s.id) !== null), colours: detail.colours, frameTypes };
}

/** Lowest and highest unit price on offer (cheapest size, frame type and colour vs dearest), for JSON-LD offers. */
function priceRange(o: Pick<ProductDto, "sizes" | "colours" | "frameTypes">, discountPct: number | null): ProductDto["priceRange"] {
  if (o.sizes.length === 0 || o.colours.length === 0) return null;
  const withFrame = (pick: "min" | "max") => o.sizes.map((s) => s.priceCents + (frameTypeRangeAt(o.frameTypes, s.id)?.[pick] ?? 0));
  const surcharges = o.colours.map((c) => c.surchargeCents);
  return {
    lowCents: fromPrice(withFrame("min"), Math.min(...surcharges), discountPct),
    highCents: unitPrice(Math.max(...withFrame("max")), Math.max(...surcharges), 0, discountPct).price,
  };
}

/**
 * Storefront reads (prompt 04). Anonymous callers are allowed: everything here is public. Only
 * active products and visible categories are returned; drafts and hidden categories are 404.
 */
export class CatalogPublicService {
  constructor(private readonly d: CatalogPublicDeps) {}

  /** Visible categories in the owner's order. */
  async listCategories(_options: { readonly visibleOnly: true } = { visibleOnly: true }): Promise<CategoryDto[]> {
    return (await this.d.reads.listVisibleCategories(this.d.db)).map((c) => this.categoryDto(c));
  }

  /**
   * A visible category with its products in the owner's order, or a redirect for a renamed slug.
   * @throws NotFoundError for unknown or hidden categories.
   */
  async getCategoryBySlug(slug: string): Promise<CategoryLookup> {
    if (!isSlug(slug)) throw new NotFoundError();
    const category = await this.d.reads.findCategoryBySlug(this.d.db, slug);
    if (category?.visible) {
      const { items } = listProducts(await this.d.reads.activeProductCards(this.d.db), { categoryId: category.id, sort: "featured", limit: Number.MAX_SAFE_INTEGER, now: this.d.clock.now() });
      return { category: this.categoryDto(category), products: items.map((c) => this.cardDto(c)) };
    }
    if (category) throw new NotFoundError();
    const target = await this.d.reads.findRedirect(this.d.db, "category", slug);
    const live = target ? await this.d.reads.findCategoryBySlug(this.d.db, target) : null;
    if (!live?.visible) throw new NotFoundError();
    return { redirect: `/collections/${live.slug}` };
  }

  /**
   * The full product for its page. An archived product redirects to its first visible collection;
   * an old slug redirects (one hop) to the current one.
   * @throws NotFoundError for drafts and unknown slugs.
   */
  async getProductBySlug(slug: string): Promise<ProductLookup> {
    if (!isSlug(slug)) throw new NotFoundError();
    const product = await this.d.reads.findProductBySlug(this.d.db, slug);
    if (product) return this.resolve(product, false);
    const target = await this.d.reads.findRedirect(this.d.db, "product", slug);
    const current = target ? await this.d.reads.findProductBySlug(this.d.db, target) : null;
    if (!current) throw new NotFoundError();
    return this.resolve(current, true);
  }

  /** Purchasable active products, filtered and sorted, in pages (keyset cursor). */
  async listProducts(query: ListProductsQuery = {}): Promise<{ readonly items: ProductCardDto[]; readonly nextCursor: string | null }> {
    const categoryId = query.categorySlug === undefined ? undefined : await this.visibleCategoryId(query.categorySlug);
    const special = query.special && SPECIAL_COLLECTIONS.includes(query.special) ? query.special : undefined;
    const limit = Math.min(Math.max(1, Math.trunc(query.limit ?? DEFAULT_LIST_LIMIT)), MAX_LIST_LIMIT);
    const [cards, occasionIds] = await Promise.all([this.d.reads.activeProductCards(this.d.db), special === "personalised" ? this.visibleOccasionIds() : undefined]);
    const page = listProducts(cards, { categoryId, special, occasionIds, sort: query.sort ?? "featured", cursor: query.cursor, limit, now: this.d.clock.now() });
    return { items: page.items.map((c) => this.cardDto(c)), nextCursor: page.nextCursor };
  }

  /** @throws NotFoundError for an unknown, malformed or hidden category slug. */
  private async visibleCategoryId(slug: string): Promise<string> {
    const category = isSlug(slug) ? await this.d.reads.findCategoryBySlug(this.d.db, slug) : null;
    if (!category?.visible) throw new NotFoundError();
    return category.id;
  }

  /** The ids of the visible occasion categories (the Personalised collection lists their products). */
  private async visibleOccasionIds(): Promise<ReadonlySet<string>> {
    const categories = await this.d.reads.listVisibleCategories(this.d.db);
    return new Set(categories.filter((c) => c.type === "occasion").map((c) => c.id));
  }

  /** Up to `limit` other products: ones sharing a category first, then the rest, in featured order. */
  async relatedProducts(productId: string, limit = 4): Promise<ProductCardDto[]> {
    const { items } = listProducts(await this.d.reads.activeProductCards(this.d.db), { sort: "featured", limit: Number.MAX_SAFE_INTEGER, now: this.d.clock.now() });
    const self = items.find((c) => c.id === productId);
    const others = items.filter((c) => c.id !== productId);
    const shares = (c: ProductCardRecord): boolean => (self ? c.categoryIds.some((id) => self.categoryIds.includes(id)) : false);
    return [...others.filter(shares), ...others.filter((c) => !shares(c))].slice(0, Math.max(0, limit)).map((c) => this.cardDto(c));
  }

  /** Active sizes, colours and add-ons plus delivery settings (configurator and checkout). */
  getStoreOptions(): Promise<StoreOptionsDto> {
    return this.d.storeOptions.getStoreOptions();
  }

  /** Slugs to prerender and list in the sitemap: active products and visible categories. */
  async listPublicSlugs(): Promise<{ readonly products: string[]; readonly categories: string[] }> {
    const [cards, categories] = await Promise.all([this.d.reads.activeProductCards(this.d.db), this.d.reads.listVisibleCategories(this.d.db)]);
    return { products: cards.map((c) => c.slug), categories: categories.map((c) => c.slug) };
  }

  /**
   * Every active, purchasable product as a full DTO, in the owner's order: the sitemap, the product
   * feed and share images (prompt 14). One detail read per product; callers cache the result.
   */
  async listPublishedProducts(): Promise<ProductDto[]> {
    const cards = await this.d.reads.activeProductCards(this.d.db);
    const records = await Promise.all(cards.map((c) => this.d.reads.findProductBySlug(this.d.db, c.slug)));
    const active = records.filter((r): r is ProductRecord => r?.status === "active");
    return Promise.all(active.map((r) => this.productDto(r)));
  }

  /** Visible categories' slugs with their last change, ISO strings (the sitemap). */
  async listCategoryDates(): Promise<{ readonly slug: string; readonly updatedAt: string }[]> {
    return (await this.d.reads.visibleCategoryDates(this.d.db)).map((c) => ({ slug: c.slug, updatedAt: c.updatedAt.toISOString() }));
  }

  private async resolve(product: ProductRecord, viaRedirect: boolean): Promise<ProductLookup> {
    if (product.status === "draft") throw new NotFoundError();
    if (product.status === "archived") {
      const category = await this.d.reads.firstVisibleCategorySlug(this.d.db, product.id);
      return { redirect: `/collections/${category ?? (product.kind === "wall_art" ? "wall-art" : "personalised")}` };
    }
    if (viaRedirect) return { redirect: `/products/${product.slug}` };
    return { product: await this.productDto(product) };
  }

  private async productDto(p: ProductRecord): Promise<ProductDto> {
    const detail = await this.d.reads.productDetail(this.d.db, p.id);
    const offered = offer(detail);
    const discountPct = liveDiscount(p, this.d.clock.now());
    return {
      id: p.id, slug: p.slug, name: p.name, kind: p.kind, description: p.description, included: p.included,
      photoSlots: p.photoSlots, textFields: p.textFields, isNew: p.isNew, discountPct,
      discountEndsAt: discountPct === null ? null : (p.discountEndsAt?.toISOString() ?? null),
      images: detail.images.map((i) => ({ url: this.d.assets.url(i.key), alt: i.alt })),
      categories: detail.categories, ...offered,
      available: offered.sizes.length > 0 && offered.colours.length > 0,
      stock: stockOf(p),
      priceRange: priceRange(offered, discountPct),
      seoTitle: p.seoTitle, seoDescription: p.seoDescription, updatedAt: p.updatedAt.toISOString(),
    };
  }

  private cardDto(c: Purchasable): ProductCardDto {
    const { baseCents, saleCents } = cardPrices(c, this.d.clock.now());
    return {
      id: c.id, slug: c.slug, name: c.name, kind: c.kind, photoSlots: c.photoSlots, isNew: c.isNew,
      images: c.images.map((i) => ({ url: this.d.assets.url(i.key), alt: i.alt })),
      discountPct: liveDiscount(c, this.d.clock.now()), fromPriceCents: baseCents, fromSaleCents: saleCents, soldOut: c.soldOut,
      categoryIds: c.categoryIds, createdAt: c.createdAt.toISOString(),
    };
  }

  private categoryDto(c: CategoryRecord): CategoryDto {
    return {
      id: c.id, slug: c.slug, name: c.name, type: c.type, description: c.description, intro: c.intro, outro: c.outro,
      seoTitle: c.seoTitle, seoDescription: c.seoDescription, imageUrl: c.imageKey ? this.d.assets.url(c.imageKey) : null, featured: c.featured,
    };
  }
}
