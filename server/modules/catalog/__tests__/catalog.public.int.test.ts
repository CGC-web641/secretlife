import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { categoryFieldsOf, createCatalogHarness, detailsOf, type CatalogHarness } from "./catalog-harness";

let testDb: TestDb;
let h: CatalogHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCatalogHarness(testDb.db);
});

const pub = () => h.c.catalog.public;
const slugs = (items: readonly { slug: string }[]) => items.map((i) => i.slug);

describe("visibility", () => {
  it("lists only visible categories, in the owner's order", async () => {
    const a = await h.category({ slug: "birthday" });
    await h.category({ slug: "hidden-one", visible: false });
    const b = await h.category({ slug: "wedding" });
    await h.c.catalog.categories.reorder(h.owner, { ids: [b.id, a.id, (await h.c.catalog.categories.list(h.owner)).find((c) => c.slug === "hidden-one")?.id ?? ""] });
    expect(slugs(await pub().listCategories())).toEqual(["wedding", "birthday"]);
  });

  it("lists only active products, and drafts and archived ones never appear in a category", async () => {
    const cat = await h.category({ slug: "birthday" });
    const active = await h.product({ categoryIds: [cat.id] });
    await h.product({ categoryIds: [cat.id], status: "draft" });
    const archived = await h.product({ categoryIds: [cat.id] });
    await h.c.catalog.products.archive(h.owner, { id: archived.id });
    expect(slugs((await pub().listProducts()).items)).toEqual([active.slug]);
    const page = await pub().getCategoryBySlug("birthday");
    expect("category" in page && slugs(page.products)).toEqual([active.slug]);
  });

  it("gives 404 for a draft product, an unknown slug, a malformed slug and a hidden category", async () => {
    const draft = await h.product({ status: "draft" });
    await h.category({ slug: "secret-occasion", visible: false });
    await expect(pub().getProductBySlug(draft.slug)).rejects.toBeInstanceOf(NotFoundError);
    await expect(pub().getProductBySlug("no-such-frame")).rejects.toBeInstanceOf(NotFoundError);
    await expect(pub().getProductBySlug("../etc/passwd")).rejects.toBeInstanceOf(NotFoundError);
    await expect(pub().getCategoryBySlug("secret-occasion")).rejects.toBeInstanceOf(NotFoundError);
    await expect(pub().getCategoryBySlug("Not A Slug")).rejects.toBeInstanceOf(NotFoundError);
    await expect(pub().listProducts({ categorySlug: "secret-occasion" })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("returns the full product with only active sizes and colours, and live image URLs", async () => {
    const cat = await h.category({ slug: "anniversary", name: "Anniversary" });
    const small = await h.size({ label: "Small", widthIn: 6, heightIn: 8 });
    const large = await h.size({ label: "Large", widthIn: 16, heightIn: 20 });
    const black = await h.colour({ name: "Matte Black" });
    const oak = await h.colour({ name: "Natural Oak", hex: "#C49A6C", surchargeCents: 30_000 });
    const p = await h.product({ categoryIds: [cat.id], sizes: [{ sizeId: small, priceCents: 249_000 }, { sizeId: large, priceCents: 799_000 }], colourIds: [black, oak] });
    await h.c.settings.options.saveSize(h.owner, { id: large, label: "Large", widthIn: 16, heightIn: 20, basePriceCents: 799_000, active: false });
    const found = await pub().getProductBySlug(p.slug);
    if (!("product" in found)) throw new Error("expected a product");
    const product = found.product;
    expect(product.sizes).toEqual([{ id: small, label: "Small", widthIn: 6, heightIn: 8, priceCents: 249_000 }]);
    expect(product.colours.map((c) => [c.name, c.hex, c.surchargeCents])).toEqual([["Matte Black", "#1d1d1d", 0], ["Natural Oak", "#c49a6c", 30_000]]);
    expect(product.categories).toEqual([{ id: cat.id, slug: "anniversary", name: "Anniversary" }]);
    expect(product.images[0]?.url).toMatch(/^https:\/\/images\.secretlife\.test\/catalog\//);
    expect(product.available).toBe(true);
  });

  it("keeps the page (available: false) but leaves lists when every size is inactive", async () => {
    const size = await h.size({ label: "Only size" });
    const p = await h.product({ sizes: [{ sizeId: size, priceCents: 300_000 }] });
    await h.c.settings.options.saveSize(h.owner, { id: size, label: "Only size", widthIn: 12, heightIn: 16, basePriceCents: 549_000, active: false });
    const found = await pub().getProductBySlug(p.slug);
    expect("product" in found && found.product.available).toBe(false);
    expect((await pub().listProducts()).items).toEqual([]);
  });
});

describe("redirects", () => {
  it("sends an archived product to its first visible collection, or to its kind's collection", async () => {
    const hidden = await h.category({ slug: "hidden", visible: false });
    const cat = await h.category({ slug: "graduation" });
    const p = await h.product({ categoryIds: [hidden.id, cat.id] });
    const orphan = await h.product({ details: { kind: "wall_art", photoSlots: 0 } });
    await h.c.catalog.products.archive(h.owner, { id: p.id });
    await h.c.catalog.products.archive(h.owner, { id: orphan.id });
    expect(await pub().getProductBySlug(p.slug)).toEqual({ redirect: "/collections/graduation" });
    expect(await pub().getProductBySlug(orphan.slug)).toEqual({ redirect: "/collections/wall-art" });
  });

  it("follows a renamed slug in one hop, even after several renames", async () => {
    const p = await h.product({ details: { slug: "first-name" } });
    const rename = async (slug: string) => {
      await h.c.catalog.products.update(h.owner, { id: p.id, details: { ...detailsOf(await h.adminProduct(p.id)), slug } });
    };
    await rename("second-name");
    await rename("third-name");
    expect(await pub().getProductBySlug("first-name")).toEqual({ redirect: "/products/third-name" });
    expect(await pub().getProductBySlug("second-name")).toEqual({ redirect: "/products/third-name" });
    expect(await h.redirects()).toEqual([
      { entity: "product", oldSlug: "first-name", newSlug: "third-name" },
      { entity: "product", oldSlug: "second-name", newSlug: "third-name" },
    ]);
  });

  it("follows a renamed category slug and 404s a redirect whose target is hidden", async () => {
    const cat = await h.category({ slug: "old-occasion" });
    await h.c.catalog.categories.update(h.owner, { ...categoryFieldsOf(await h.adminCategory(cat.id)), slug: "new-occasion" });
    expect(await pub().getCategoryBySlug("old-occasion")).toEqual({ redirect: "/collections/new-occasion" });
    await h.c.catalog.categories.setVisibility(h.owner, { id: cat.id, visible: false });
    await expect(pub().getCategoryBySlug("old-occasion")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("listing", () => {
  async function priced(price: number, overrides: Parameters<CatalogHarness["product"]>[0] = {}) {
    const size = await h.size();
    return h.product({ sizes: [{ sizeId: size, priceCents: price }], ...overrides });
  }

  it("sorts by featured order, price (after live discounts) and newest", async () => {
    const a = await priced(500_000);
    h.c.ports.clock.advance(60_000);
    const b = await priced(300_000);
    h.c.ports.clock.advance(60_000);
    const c = await priced(450_000, { details: { discountPct: 50 } });
    expect(slugs((await pub().listProducts({ sort: "featured" })).items)).toEqual([a.slug, b.slug, c.slug]);
    expect(slugs((await pub().listProducts({ sort: "price_asc" })).items)).toEqual([c.slug, b.slug, a.slug]);
    expect(slugs((await pub().listProducts({ sort: "price_desc" })).items)).toEqual([a.slug, b.slug, c.slug]);
    expect(slugs((await pub().listProducts({ sort: "newest" })).items)).toEqual([c.slug, b.slug, a.slug]);
  });

  it("pages with a stable cursor: no repeats or gaps when a product is added between pages", async () => {
    const made = [];
    for (let i = 0; i < 5; i++) made.push(await priced(200_000 + i * 10_000));
    const first = await pub().listProducts({ sort: "price_asc", limit: 2 });
    expect(slugs(first.items)).toEqual([made[0]?.slug, made[1]?.slug]);
    expect(first.nextCursor).not.toBeNull();
    await priced(100_000); // cheaper than everything: belongs before the cursor
    const second = await pub().listProducts({ sort: "price_asc", limit: 2, cursor: first.nextCursor ?? "" });
    expect(slugs(second.items)).toEqual([made[2]?.slug, made[3]?.slug]);
    const third = await pub().listProducts({ sort: "price_asc", limit: 2, cursor: second.nextCursor ?? "" });
    expect(slugs(third.items)).toEqual([made[4]?.slug]);
    expect(third.nextCursor).toBeNull();
  });

  it("rejects a tampered cursor or one from another sort order", async () => {
    await priced(100_000);
    await priced(200_000);
    const page = await pub().listProducts({ sort: "featured", limit: 1 });
    await expect(pub().listProducts({ sort: "newest", cursor: page.nextCursor ?? "" })).rejects.toBeInstanceOf(ValidationError);
    await expect(pub().listProducts({ cursor: "not-a-cursor!" })).rejects.toBeInstanceOf(ValidationError);
    await expect(pub().listProducts({ cursor: "eyJ4IjoxfQ" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("filters the special collections; an expired discount leaves Special Offers", async () => {
    const fresh = await priced(300_000, { details: { isNew: true } });
    const offer = await priced(300_000, { details: { discountPct: 10 } });
    await priced(300_000, { details: { discountPct: 20, discountEndsAt: "2026-12-09T00:00:00.000Z" } });
    const art = await priced(300_000, { details: { kind: "wall_art", photoSlots: 0 } });
    expect(slugs((await pub().listProducts({ special: "new-arrivals" })).items)).toEqual([fresh.slug]);
    expect(slugs((await pub().listProducts({ special: "special-offers" })).items)).toEqual([offer.slug]);
    expect(slugs((await pub().listProducts({ special: "wall-art" })).items)).toEqual([art.slug]);
    expect((await pub().listProducts({ special: "personalised" })).items).toHaveLength(3);
  });

  it("lists every product in a visible occasion under Personalised, whatever its kind", async () => {
    const birthday = await h.category({ slug: "birthday" });
    const hidden = await h.category({ slug: "retired-occasion", visible: false });
    const kitchen = await h.category({ slug: "kitchen-wall-art", type: "collection" });
    const occasionArt = await priced(300_000, { categoryIds: [birthday.id], details: { kind: "wall_art", photoSlots: 0 } });
    const frame = await priced(300_000);
    await priced(300_000, { categoryIds: [kitchen.id], details: { kind: "wall_art", photoSlots: 0 } });
    await priced(300_000, { categoryIds: [hidden.id], details: { kind: "wall_art", photoSlots: 0 } });
    expect(slugs((await pub().listProducts({ special: "personalised" })).items).sort()).toEqual([occasionArt.slug, frame.slug].sort());
  });

  it("ends a discount once its end date passes", async () => {
    const p = await priced(400_000, { details: { discountPct: 25, discountEndsAt: "2026-12-11T00:00:00.000Z" } });
    expect((await pub().listProducts()).items[0]?.discountPct).toBe(25);
    h.c.ports.clock.advance(2 * 24 * 3600 * 1000);
    expect((await pub().listProducts()).items[0]?.discountPct).toBeNull();
    const found = await pub().getProductBySlug(p.slug);
    expect("product" in found && [found.product.discountPct, found.product.discountEndsAt]).toEqual([null, null]);
  });

  it("orders related products: same category first, no duplicates, never the product itself", async () => {
    const birthday = await h.category({ slug: "birthday" });
    const wedding = await h.category({ slug: "wedding" });
    const other1 = await h.product({ categoryIds: [wedding.id] });
    const self = await h.product({ categoryIds: [birthday.id, wedding.id] });
    const sibling = await h.product({ categoryIds: [birthday.id] });
    const other2 = await h.product();
    const related = slugs(await pub().relatedProducts(self.id, 4));
    expect(related).toEqual([other1.slug, sibling.slug, other2.slug]);
    expect(slugs(await pub().relatedProducts(sibling.id, 2))).toEqual([self.slug, other1.slug]);
  });

  it("lists public slugs and active store options with delivery defaults", async () => {
    const cat = await h.category({ slug: "birthday" });
    const p = await h.product({ categoryIds: [cat.id] });
    await h.product({ status: "draft" });
    expect(await pub().listPublicSlugs()).toEqual({ products: [p.slug], categories: ["birthday"] });
    const options = await pub().getStoreOptions();
    expect(options.delivery).toEqual({ feeCents: 40_000, freeThresholdCents: 1_200_000 });
    expect(options.sizes.length).toBeGreaterThan(0);
  });

  it("shows wall art stock as the owner set it, and never the quantity of a sold-out product", async () => {
    const print = (stockQuantity: number | null, soldOut: boolean) => h.product({ details: { kind: "wall_art", photoSlots: 0, stockQuantity, soldOut } });
    const inStock = await print(5, false);
    const noneLeft = await print(0, false);
    const soldOut = await print(5, true);
    const frame = await h.product();
    const stockOf = async (slug: string) => {
      const found = await pub().getProductBySlug(slug);
      return "product" in found ? found.product.stock : undefined;
    };
    expect(await stockOf(inStock.slug)).toEqual({ soldOut: false, quantity: 5 });
    expect(await stockOf(noneLeft.slug)).toEqual({ soldOut: true, quantity: null });
    expect(await stockOf(soldOut.slug)).toEqual({ soldOut: true, quantity: null });
    expect(await stockOf(frame.slug)).toBeNull();
    const cards = (await pub().listProducts()).items;
    expect(cards.filter((c) => c.soldOut).map((c) => c.slug).toSorted()).toEqual([noneLeft.slug, soldOut.slug].toSorted());
    expect(JSON.stringify(cards)).not.toContain("uantity");
  });
});
