import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { categories, products } from "@/server/db/schema";
import { createCatalogHarness, type CatalogHarness } from "@/server/modules/catalog/__tests__/catalog-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { buildSitemap } from "..";

// Prompt 14: the sitemap lists only published content, with real dates and images.

const ORIGIN = "https://www.secretlife.lk";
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

async function sitemap(infoPages: readonly string[] = ["how-it-works", "shipping"]) {
  const data = await h.c.seo.data.sitemapData();
  return buildSitemap({ origin: ORIGIN, ...data, infoPages });
}

describe("sitemap", () => {
  it("includes only active products and visible categories", async () => {
    const birthday = await h.category({ slug: "birthday" });
    await h.category({ slug: "hidden-occasion", visible: false });
    const active = await h.product({ categoryIds: [birthday.id] });
    const draft = await h.product({ status: "draft" });
    const archived = await h.product();
    await h.c.catalog.products.archive(h.owner, { id: archived.id });

    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain(`${ORIGIN}/products/${active.slug}`);
    expect(urls).toContain(`${ORIGIN}/collections/birthday`);
    expect(urls).not.toContain(`${ORIGIN}/products/${draft.slug}`);
    expect(urls).not.toContain(`${ORIGIN}/products/${archived.slug}`);
    expect(urls).not.toContain(`${ORIGIN}/collections/hidden-occasion`);
  });

  it("uses each product's and category's updated_at as lastModified", async () => {
    const birthday = await h.category({ slug: "birthday" });
    const p = await h.product({ categoryIds: [birthday.id] });
    const [row] = await testDb.db.select({ updatedAt: products.updatedAt }).from(products).where(eq(products.id, p.id));
    const [cat] = await testDb.db.select({ updatedAt: categories.updatedAt }).from(categories).where(eq(categories.id, birthday.id));
    const entries = await sitemap();
    expect(entries.find((e) => e.url.endsWith(`/products/${p.slug}`))?.lastModified).toBe(row?.updatedAt.toISOString());
    const latest = [row?.updatedAt.toISOString() ?? "", cat?.updatedAt.toISOString() ?? ""].sort().at(-1);
    expect(entries.find((e) => e.url.endsWith("/collections/birthday"))?.lastModified).toBe(latest);
  });

  it("lists each product's images as absolute URLs", async () => {
    const p = await h.product();
    const entry = (await sitemap()).find((e) => e.url.endsWith(`/products/${p.slug}`));
    expect(entry?.images).toHaveLength(1);
    expect(entry?.images?.[0]).toMatch(/^https:\/\/images\.secretlife\.test\/catalog\/image-\d+\.jpg$/u);
  });

  it("includes home, the built-in collections and the approved information pages", async () => {
    await h.product();
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toEqual(expect.arrayContaining([
      `${ORIGIN}/`, `${ORIGIN}/collections/personalised`, `${ORIGIN}/collections/wall-art`, `${ORIGIN}/collections/new-arrivals`,
      `${ORIGIN}/collections/special-offers`, `${ORIGIN}/pages/how-it-works`, `${ORIGIN}/pages/shipping`,
    ]));
  });

  it("never lists private, token or admin URLs, and every URL is absolute https on the canonical host", async () => {
    const birthday = await h.category({ slug: "birthday" });
    await h.product({ categoryIds: [birthday.id] });
    for (const { url, images } of await sitemap()) {
      expect(url.startsWith(`${ORIGIN}/`)).toBe(true);
      expect(url).not.toMatch(/\/(admin|checkout|account|proof|order|api|cart|login)(\/|$)/u);
      expect(url).not.toContain("?");
      for (const image of images ?? []) expect(image).toMatch(/^https:\/\//u);
    }
  });

  it("is just the home page and the fixed pages for an empty shop (no made-up dates)", async () => {
    const entries = await sitemap([]);
    expect(entries.map((e) => e.url)).toEqual([`${ORIGIN}/`, ...["new-arrivals", "special-offers", "personalised", "wall-art"].map((s) => `${ORIGIN}/collections/${s}`)]);
    expect(entries.every((e) => e.lastModified === undefined)).toBe(true);
  });
});
