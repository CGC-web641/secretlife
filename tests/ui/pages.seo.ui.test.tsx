import { storeNav } from "@/components/layout/store-nav";
import { act, render, screen } from "@testing-library/react";
import type { Metadata } from "next";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CollectionView, HomeView, PageResult } from "@/server/http/catalog-pages";
import type { CategoryDto, ProductCardDto, ProductDto } from "@/shared/catalog";
import type { HomeContentDto } from "@/shared/schemas/settings";
import { productDto } from "./catalog-fixtures";
import { renderWithCart } from "./helpers";

// Prompt 14: the home, a collection and a product page each have exactly one <h1>, their own
// title, a meta description and a clean canonical; a collection's intro and outro copy is in the
// server-rendered HTML.

const catalog = vi.hoisted(() => ({ home: vi.fn(), highlights: vi.fn(), collection: vi.fn(), product: vi.fn(), related: vi.fn(), storeOptions: vi.fn(), slugs: vi.fn(), reviews: vi.fn() }));
const content = vi.hoisted(() => ({ homeContent: vi.fn() }));
vi.mock("@/server/http/home-content", () => content);
// The review form asks who is signed in after it mounts; here nobody is.
vi.mock("@/app/(store)/products/reviews-actions", () => ({
  loadMyReviewAction: () => Promise.resolve({ ok: true, data: { signedIn: false } }),
  saveReviewAction: vi.fn(),
}));
vi.mock("@/server/http/catalog-pages", async (importOriginal) => ({ ...(await importOriginal<object>()), catalogPages: catalog }));

const card = (slug: string, name: string): ProductCardDto => ({
  id: `id-${slug}`, slug, name, kind: "personalised", images: [{ url: "/placeholders/frame.svg", alt: name }], photoSlots: 1, isNew: true,
  discountPct: null, fromPriceCents: 349_000, fromSaleCents: 349_000, soldOut: false, categoryIds: [], createdAt: "2026-12-01T00:00:00.000Z",
});

const BIRTHDAY: CategoryDto = {
  id: "c1", slug: "birthday", name: "Birthday", type: "occasion", description: "Frames for birthdays.",
  intro: "Celebrate every year with a frame made from your own photos.", outro: "Every birthday frame is designed by hand and proofed before printing.",
  seoTitle: null, seoDescription: null, imageUrl: null, featured: true,
};

const found = <T,>(value: T): PageResult<T> => ({ kind: "found", value });
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

const CONTENT: HomeContentDto = { banners: [], popup: null, offer: { eyebrow: "Limited time", title: "Special offers", text: "", imageUrl: null }, reviews: [] };

beforeEach(() => {
  content.homeContent.mockResolvedValue(CONTENT);
  const home: HomeView = { categories: [BIRTHDAY], newArrivals: [card("a", "Alpha Frame")], topOffer: { discountPct: 25, image: null } };
  catalog.home.mockResolvedValue(home);
  catalog.collection.mockResolvedValue(found<CollectionView>({ slug: "birthday", name: "Birthday", description: BIRTHDAY.description, category: BIRTHDAY, products: [card("a", "Alpha Frame"), card("b", "Bravo Frame")] }));
  catalog.product.mockResolvedValue(found<ProductDto>(productDto("classic-photo-frame")));
  catalog.related.mockResolvedValue([card("b", "Bravo Frame")]);
  catalog.reviews.mockResolvedValue({
    count: 2, average: 4.5, distribution: [1, 1, 0, 0, 0],
    reviews: [{ id: "r1", rating: 5, comment: "Lovely.", authorName: "Nimali P.", verifiedBuyer: true, date: "2026-12-20T00:00:00.000Z" }, { id: "r2", rating: 4, comment: null, authorName: "Kasun", verifiedBuyer: false, date: "2026-12-19T00:00:00.000Z" }],
  });
  catalog.storeOptions.mockResolvedValue({ sizes: [], colours: [], addOns: [], delivery: { feeCents: 40_000, freeThresholdCents: 1_200_000 } });
});

/** The <title> with the root layout's "%s | Secret Life" template applied. */
function titleOf(meta: Metadata): string {
  const t = meta.title;
  if (typeof t === "string") return `${t} | Secret Life`;
  if (t && typeof t === "object" && "absolute" in t && typeof t.absolute === "string") return t.absolute;
  throw new Error("page has no title");
}

async function pages() {
  const home = await import("@/app/(store)/page");
  const collection = await import("@/app/(store)/collections/[slug]/page");
  const product = await import("@/app/(store)/products/[slug]/page");
  return {
    home: { meta: home.metadata, ui: await home.default() },
    collection: { meta: await collection.generateMetadata(params("birthday")), ui: await collection.default(params("birthday")) },
    product: { meta: await product.generateMetadata(params("classic-photo-frame")), ui: await product.default(params("classic-photo-frame")) },
  };
}

describe("storefront pages", () => {
  it("link the home page only to occasions and collections that exist", async () => {
    // Regression: the home page had fixed links (/collections/wedding) that 404 when the owner's occasion is /collections/weddings.
    const builtIn = ["new-arrivals", "special-offers", "personalised", "wall-art"];
    const weddings = { ...BIRTHDAY, id: "c2", slug: "weddings", name: "Weddings", featured: false };
    catalog.home.mockResolvedValue({ ...((await catalog.home()) as HomeView), categories: [weddings] });
    const { container, getByRole } = render((await pages()).home.ui);
    const linked = [...container.querySelectorAll('a[href^="/collections/"]')].map((a) => a.getAttribute("href")?.split("/")[2] ?? "");
    expect(linked.filter((slug) => ![...builtIn, "weddings"].includes(slug))).toEqual([]);
    expect(getByRole("region", { name: "Shop by occasion" }).querySelector("a")?.getAttribute("href")).toBe("/collections/weddings");
  });

  it("give Wall Art its own section between How it works and Special offers", async () => {
    const wallArt = (slug: string, name: string, featured = false): CategoryDto => ({ ...BIRTHDAY, id: slug, slug, name, type: "collection", featured });
    const home = (await catalog.home()) as HomeView;
    catalog.home.mockResolvedValue({ ...home, categories: [BIRTHDAY, wallArt("wall-art", "Wall Art", true), wallArt("baby-wall-art", "Baby Wall Art"), wallArt("kitchen-wall-art", "Kitchen Wall Art")] });
    const { container, getByRole } = render((await pages()).home.ui);
    const names = (region: string) => [...getByRole("region", { name: region }).querySelectorAll("a")].map((a) => a.textContent);
    expect(names("Shop by occasion")).toEqual(["Birthday"]);
    // The old catch-all "Wall Art" category isn't a tile beside its own subcategories.
    expect(names("Shop wall art")).toEqual(["Baby Wall Art", "Kitchen Wall Art"]);
    const order = [...container.querySelectorAll("section[aria-labelledby]")].map((s) => s.getAttribute("aria-labelledby"));
    expect(order.slice(order.indexOf("how"), order.indexOf("special-offers-title") + 1)).toEqual(["how", "wall-art-title", "special-offers-title"]);
  });

  it("have a home page section for each header menu link", async () => {
    const home = (await catalog.home()) as HomeView;
    catalog.home.mockResolvedValue({ ...home, categories: [BIRTHDAY, { ...BIRTHDAY, id: "c9", slug: "baby-wall-art", name: "Baby Wall Art", type: "collection" }] });
    const { container } = render((await pages()).home.ui);
    const nav = storeNav({ categories: [{ type: "occasion" }, { type: "collection" }], hasNewArrivals: true, hasOffer: true });
    for (const { href } of nav) expect(container.querySelector(`section${href.slice(1)}`), href).not.toBeNull();
  });

  it("show New arrivals and Special offers on the home page only when there is something in them", async () => {
    const full = render((await pages()).home.ui);
    expect(full.getByRole("region", { name: "New arrivals" })).toBeTruthy();
    expect(full.getByRole("region", { name: "Special offers" }).textContent).toContain("Up to 25% off");
    full.unmount();

    catalog.home.mockResolvedValue({ categories: [BIRTHDAY], newArrivals: [], topOffer: null } satisfies HomeView);
    const bare = render((await pages()).home.ui);
    expect(bare.queryByRole("region", { name: "New arrivals" })).toBeNull();
    expect(bare.queryByRole("region", { name: "Special offers" })).toBeNull();
  });

  it("use the owner's words and image in the offers panel, and hide customer feedback until there is some", async () => {
    const plain = render((await pages()).home.ui);
    expect(plain.queryByRole("region", { name: "Loved by our customers" })).toBeNull();
    expect(plain.getByAltText(/2027 desk calendars/)).toBeTruthy(); // The built-in banner.
    plain.unmount();

    content.homeContent.mockResolvedValue({
      banners: [{ url: "/banners/owner.png", phoneUrl: null, alt: "Owner banner" }],
      popup: null,
      offer: { eyebrow: "", title: "Season sale", text: "Two for one", imageUrl: "/placeholders/sale.svg" },
      reviews: [{ quote: "Beautiful frame", name: "Amanda P." }, { quote: "So quick", name: "Ravi" }],
    } satisfies HomeContentDto);
    const view = render((await pages()).home.ui);
    expect(view.getByAltText("Owner banner")).toBeTruthy();
    expect(view.queryByAltText(/2027 desk calendars/)).toBeNull();
    const offers = view.getByRole("region", { name: "Season sale" });
    expect(offers.textContent).toContain("Two for one");
    expect(offers.textContent).not.toContain("25%");
    expect(offers.querySelector("img")?.getAttribute("src")).toContain("sale.svg");
    expect(view.getByRole("region", { name: "Loved by our customers" }).textContent).toContain("Amanda P.");
  });

  it("show the owner's pop-up only while its page has something in it", async () => {
    vi.useFakeTimers();
    localStorage.clear();
    const popup = { kind: "special_offers" as const, picture: null, buttonLabel: "Shop the sale", note: "" };
    content.homeContent.mockResolvedValue({ ...CONTENT, popup });
    const shown = async () => {
      const view = render((await pages()).home.ui);
      act(() => { vi.advanceTimersByTime(4000); });
      const dialog = view.queryByRole("dialog", { name: "Special offers" });
      view.unmount();
      return dialog !== null;
    };
    try {
      catalog.highlights.mockResolvedValue([]);
      expect(await shown()).toBe(false);
      catalog.highlights.mockResolvedValue([card("a", "Alpha Frame")]);
      expect(await shown()).toBe(true);
      expect(catalog.highlights).toHaveBeenCalledWith("special_offers");
    } finally {
      vi.useRealTimers();
    }
  });

  it("end the home page with the story and the three promises", async () => {
    const { getByRole, queryByText } = render((await pages()).home.ui);
    expect(getByRole("region", { name: /place of secret hearts/ })).toBeTruthy();
    expect([...getByRole("region", { name: "Our promise" }).querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Premium archival prints", "Island-wide delivery", "Personalised experience"]);
    expect(queryByText("Two free revisions")).toBeNull();
  });

  it("each have exactly one h1", async () => {
    const { home, collection, product } = await pages();
    for (const ui of [home.ui, collection.ui]) {
      const { container, unmount } = render(ui);
      expect(container.querySelectorAll("h1")).toHaveLength(1);
      unmount();
    }
    const { container } = renderWithCart(product.ui);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(container.querySelector("h1")?.textContent).toBe(productDto("classic-photo-frame").name);
  });

  it("each have a unique title, a meta description and a clean canonical", async () => {
    const { home, collection, product } = await pages();
    const metas = [home.meta, collection.meta, product.meta];
    const titles = metas.map(titleOf);
    expect(new Set(titles).size).toBe(3);
    for (const meta of metas) {
      expect(String(meta.description ?? "").length).toBeGreaterThan(50);
      expect(String(meta.description ?? "").length).toBeLessThanOrEqual(155);
      expect(String(meta.alternates?.canonical)).not.toContain("?");
    }
    expect(metas.map((m) => m.alternates?.canonical)).toEqual(["/", "/collections/birthday", "/products/classic-photo-frame"]);
  });

  it("render the collection's intro and outro in the server HTML, with CollectionPage JSON-LD", async () => {
    const { collection } = await pages();
    const html = renderToString(collection.ui);
    expect(html).toContain(BIRTHDAY.intro);
    expect(html).toContain(BIRTHDAY.outro);
    expect(html).toContain('"@type":"CollectionPage"');
  });

  it("put per-size Offers in the product page's JSON-LD", async () => {
    const { product } = await pages();
    const { container } = renderWithCart(product.ui);
    const docs = Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map((s) => JSON.parse(s.textContent ?? "null") as { "@type"?: string; offers?: unknown[] });
    const productLd = docs.find((d) => d["@type"] === "Product");
    expect(productLd?.offers?.length).toBe(productDto("classic-photo-frame").sizes.length);
    expect(docs.some((d) => d["@type"] === "BreadcrumbList")).toBe(true);
  });

  it("rates the product in its JSON-LD from the reviews the page shows, and only when it shows some", async () => {
    const { product } = await pages();
    const productLd = () => Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) => JSON.parse(s.textContent ?? "null") as { "@type"?: string; aggregateRating?: unknown }).find((d) => d["@type"] === "Product");
    const first = renderWithCart(product.ui);
    expect(productLd()?.aggregateRating).toEqual({ "@type": "AggregateRating", ratingValue: 4.5, reviewCount: 2, bestRating: 5, worstRating: 1 });
    expect(screen.getByText("Lovely.")).toBeTruthy();
    first.unmount();
    catalog.reviews.mockResolvedValue({ count: 0, average: null, distribution: [0, 0, 0, 0, 0], reviews: [] });
    renderWithCart(await (await import("@/app/(store)/products/[slug]/page")).default(params("classic-photo-frame")));
    expect(productLd()?.aggregateRating).toBeUndefined();
  });
});
