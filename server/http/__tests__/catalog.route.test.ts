import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { lookupCollection, lookupProduct, settle } from "@/server/http/catalog-pages";
import { categoryFieldsOf, createCatalogHarness, detailsOf, type CatalogHarness } from "@/server/modules/catalog/__tests__/catalog-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// The product and collection pages call `settle(await catalogPages.product(slug))`. These cases run
// the same lookups against PGlite and check the response Next produces from `settle`: the real
// `permanentRedirect` (308) and `notFound` (404) throw errors whose digest carries the status.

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

/** What Next would send for a page result: a 308 with its Location, a 404, or 200. */
function respond(result: Parameters<typeof settle>[0]): { status: number; location?: string } {
  try {
    settle(result);
    return { status: 200 };
  } catch (error) {
    const digest = String((error as { digest?: unknown }).digest ?? "");
    const redirect = /^NEXT_REDIRECT;[a-z]+;(.+);(\d{3});/.exec(digest);
    if (redirect?.[1] && redirect[2]) return { status: Number(redirect[2]), location: redirect[1] };
    if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404")) return { status: 404 };
    throw error;
  }
}

describe("/products/[slug]", () => {
  it("renders an active product", async () => {
    const p = await h.product({ details: { slug: "classic" } });
    expect(respond(await lookupProduct(h.c.catalog.public, p.slug))).toEqual({ status: 200 });
  });

  it("answers a renamed slug with a 308 to the new URL", async () => {
    const p = await h.product({ details: { slug: "classic" } });
    await h.c.catalog.products.update(h.owner, { id: p.id, details: { ...detailsOf(await h.adminProduct(p.id)), slug: "classic-frame" } });
    expect(respond(await lookupProduct(h.c.catalog.public, "classic"))).toEqual({ status: 308, location: "/products/classic-frame" });
  });

  it("answers an archived product with a 308 to its collection", async () => {
    const cat = await h.category({ slug: "birthday" });
    const p = await h.product({ categoryIds: [cat.id] });
    await h.c.catalog.products.archive(h.owner, { id: p.id });
    expect(respond(await lookupProduct(h.c.catalog.public, p.slug))).toEqual({ status: 308, location: "/collections/birthday" });
  });

  it("gives 404 for a draft and for an unknown slug", async () => {
    const draft = await h.product({ status: "draft" });
    expect(respond(await lookupProduct(h.c.catalog.public, draft.slug))).toEqual({ status: 404 });
    expect(respond(await lookupProduct(h.c.catalog.public, "no-such-frame"))).toEqual({ status: 404 });
  });
});

describe("malformed slugs (security guide §10.4)", () => {
  /** A catalogue that fails the test if it's touched: a malformed slug must not reach the database. */
  const untouchable = new Proxy({}, { get: () => vi.fn(() => { throw new Error("database reached"); }) }) as Parameters<typeof lookupProduct>[0];

  it.each(["UPPER", "a", "x".repeat(200), "../etc/passwd", "wp-login.php", "slug%20with%20space", "--double"])("404s %s without a query", async (slug) => {
    expect(respond(await lookupProduct(untouchable, slug))).toEqual({ status: 404 });
    expect(respond(await lookupCollection(untouchable, slug))).toEqual({ status: 404 });
  });
});

describe("/collections/[slug]", () => {
  it("renders a category, the built-in collections, and 404s a hidden category", async () => {
    await h.category({ slug: "birthday" });
    await h.category({ slug: "hidden", visible: false });
    for (const slug of ["birthday", "personalised", "new-arrivals", "special-offers", "wall-art"]) {
      expect(respond(await lookupCollection(h.c.catalog.public, slug)), slug).toEqual({ status: 200 });
    }
    expect(respond(await lookupCollection(h.c.catalog.public, "hidden"))).toEqual({ status: 404 });
    expect(respond(await lookupCollection(h.c.catalog.public, "nothing-here"))).toEqual({ status: 404 });
  });

  it("answers a renamed category with a 308", async () => {
    const cat = await h.category({ slug: "anniversary" });
    await h.c.catalog.categories.update(h.owner, { ...categoryFieldsOf(await h.adminCategory(cat.id)), slug: "anniversaries" });
    expect(respond(await lookupCollection(h.c.catalog.public, "anniversary"))).toEqual({ status: 308, location: "/collections/anniversaries" });
  });

  it("prefers a wall-art category over the built-in filter", async () => {
    await h.category({ slug: "wall-art", name: "Wall Art Prints", type: "collection" });
    const result = await lookupCollection(h.c.catalog.public, "wall-art");
    expect(result.kind === "found" && result.value.name).toBe("Wall Art Prints");
  });


  it("lists all wall art at /collections/wall-art, whichever subcategory it is in", async () => {
    await h.category({ slug: "wall-art", name: "Wall Art", type: "collection" });
    const kitchen = await h.category({ slug: "kitchen-wall-art", name: "Kitchen Wall Art", type: "collection" });
    const print = await h.product({ categoryIds: [kitchen.id], details: { kind: "wall_art", photoSlots: 0 } });
    await h.product();
    const result = await lookupCollection(h.c.catalog.public, "wall-art");
    expect(result.kind === "found" && result.value.products.map((p) => p.slug)).toEqual([print.slug]);
  });
});
