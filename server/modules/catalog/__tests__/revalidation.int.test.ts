import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { categoryFieldsOf, createCatalogHarness, detailsOf, type CatalogHarness } from "./catalog-harness";

// Every admin write purges the public cache through the injected CacheInvalidator (the test
// container records the calls), after its transaction commits. A failed write purges nothing.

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

const SITE = ["/", "/sitemap.xml"];
const SPECIALS = ["/collections/personalised", "/collections/new-arrivals", "/collections/special-offers", "/collections/wall-art"];
const last = () => h.c.ports.cache.calls.at(-1);

describe("product writes", () => {
  it("a product save purges its page, its collections, the specials, home and the sitemap", async () => {
    const cat = await h.category({ slug: "birthday" });
    h.c.ports.cache.clear();
    const p = await h.product({ categoryIds: [cat.id], details: { slug: "classic" } });
    const product = h.c.ports.cache.calls.at(-1);
    expect(product?.tags).toEqual(["catalog", "product:classic", "category:birthday"]);
    expect(product?.paths).toEqual([...SITE, "/products/classic", "/collections/birthday", ...SPECIALS]);
    await h.c.catalog.products.update(h.owner, { id: p.id, details: { ...detailsOf(await h.adminProduct(p.id)), slug: "classic-frame" } });
    expect(last()?.tags).toEqual(["catalog", "product:classic", "product:classic-frame", "category:birthday"]);
    expect(last()?.paths).toEqual(expect.arrayContaining(["/products/classic", "/products/classic-frame"]));
  });

  it("moving a product between categories purges both collections", async () => {
    const a = await h.category({ slug: "birthday" });
    const b = await h.category({ slug: "wedding" });
    const p = await h.product({ categoryIds: [a.id], details: { slug: "classic" } });
    await h.c.catalog.productLinks.setCategories(h.owner, { productId: p.id, categoryIds: [b.id] });
    expect(last()?.tags).toEqual(["catalog", "product:classic", "category:birthday", "category:wedding"]);
    expect(last()?.paths).toEqual(expect.arrayContaining(["/collections/birthday", "/collections/wedding"]));
  });

  it.each([
    ["setStatus", (h: CatalogHarness, id: string) => h.c.catalog.products.setStatus(h.owner, { id, status: "draft" })],
    ["archive", (h: CatalogHarness, id: string) => h.c.catalog.products.archive(h.owner, { id })],
    ["setImages", async (h: CatalogHarness, id: string) => h.c.catalog.productLinks.setImages(h.owner, { productId: id, images: [{ uploadId: await h.image(), alt: "Another view" }] })],
    ["setSizes", async (h: CatalogHarness, id: string) => h.c.catalog.productLinks.setSizes(h.owner, { productId: id, sizes: [{ sizeId: await h.size(), priceCents: 100_000 }] })],
    ["setColours", async (h: CatalogHarness, id: string) => h.c.catalog.productLinks.setColours(h.owner, { productId: id, colourIds: [await h.colour()] })],
  ])("%s purges the product page", async (_name, write) => {
    const p = await h.product({ details: { slug: "classic" } });
    h.c.ports.cache.clear();
    await write(h, p.id);
    expect(last()?.tags).toEqual(["catalog", "product:classic"]);
    expect(last()?.paths).toEqual([...SITE, "/products/classic", ...SPECIALS]);
  });

  it("a duplicate purges only the copy (a draft) and lists", async () => {
    const p = await h.product({ details: { slug: "classic" } });
    await h.c.catalog.products.duplicate(h.owner, { id: p.id });
    expect(last()?.tags).toEqual(["catalog", "product:classic-copy"]);
  });

  it("a rejected write purges nothing", async () => {
    const draft = await h.c.catalog.products.create(h.owner, { name: "Draft Frame", slug: "draft-frame", kind: "personalised", description: "Short", photoSlots: 1 });
    h.c.ports.cache.clear();
    await expect(h.c.catalog.products.setStatus(h.owner, { id: draft.id, status: "active" })).rejects.toThrow();
    await expect(h.c.catalog.products.setStatus(h.designer, { id: draft.id, status: "archived" })).rejects.toThrow();
    expect(h.c.ports.cache.calls).toEqual([]);
  });
});

describe("category writes", () => {
  it("create, update (old and new slug), reorder, visibility, featured and delete purge collections, Personalised, home and sitemap", async () => {
    // Personalised lists every visible occasion's products, so any category write can change it.
    const SITE_AND_PERSONALISED = [...SITE, "/collections/personalised"];
    h.c.ports.cache.clear();
    const cat = await h.category({ slug: "birthday" });
    expect(last()).toEqual({ tags: ["catalog", "category:birthday"], paths: [...SITE_AND_PERSONALISED, "/collections/birthday"] });
    await h.c.catalog.categories.update(h.owner, { ...categoryFieldsOf(await h.adminCategory(cat.id)), slug: "birthdays" });
    expect(last()).toEqual({ tags: ["catalog", "category:birthday", "category:birthdays"], paths: [...SITE_AND_PERSONALISED, "/collections/birthday", "/collections/birthdays"] });
    await h.c.catalog.categories.reorder(h.owner, { ids: [cat.id] });
    expect(last()).toEqual({ tags: ["catalog"], paths: SITE_AND_PERSONALISED });
    await h.c.catalog.categories.setVisibility(h.owner, { id: cat.id, visible: false });
    expect(last()?.tags).toEqual(["catalog", "category:birthdays"]);
    await h.c.catalog.categories.setVisibility(h.owner, { id: cat.id, visible: true });
    await h.c.catalog.categories.setFeatured(h.owner, { id: cat.id, featured: true });
    expect(last()?.tags).toEqual(["catalog", "category:birthdays"]);
    await h.c.catalog.categories.delete(h.owner, { id: cat.id });
    expect(last()).toEqual({ tags: ["catalog", "category:birthdays"], paths: [...SITE_AND_PERSONALISED, "/collections/birthdays"] });
  });
});

describe("option writes", () => {
  it("size, colour and add-on writes purge the catalogue and the store options", async () => {
    const expected = { tags: ["catalog", "store-options"], paths: SITE };
    const size = await h.size();
    expect(last()).toEqual(expected);
    await h.colour();
    expect(last()).toEqual(expected);
    await h.c.settings.options.saveAddOn(h.owner, { code: "giftwrap", name: "Gift wrapping", priceCents: 45_000 });
    expect(last()).toEqual(expected);
    h.c.ports.cache.clear();
    await h.c.settings.options.deleteOption(h.owner, { kind: "size", id: size });
    expect(h.c.ports.cache.calls).toEqual([expected]);
  });
});
