import { JSDOM } from "jsdom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createCatalogHarness, type CatalogHarness } from "@/server/modules/catalog/__tests__/catalog-harness";
import { unitPrice } from "@/server/modules/pricing";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { feedPrice, productFeedXml } from "..";
import { productDto } from "./fixtures";

// Prompt 14: the Merchant Center / Meta product feed, from real catalogue data.

const ORIGIN = "https://www.secretlife.lk";
const G = "http://base.google.com/ns/1.0";

const seoPagesMock = vi.hoisted(() => ({ feed: vi.fn() }));
vi.mock("@/server/http/seo-pages", () => ({ seoPages: seoPagesMock }));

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

async function feedXml(): Promise<string> {
  const data = await h.c.seo.data.feedData();
  return productFeedXml({ origin: ORIGIN, ...data });
}

/** Parses as XML (throws on a malformed document) and returns the items. */
function parse(xml: string): Element[] {
  const doc = new new JSDOM().window.DOMParser().parseFromString(xml, "text/xml");
  const error = doc.getElementsByTagName("parsererror")[0];
  if (error) throw new Error(`invalid XML: ${error.textContent ?? ""}`);
  expect(doc.documentElement.nodeName).toBe("rss");
  return Array.from(doc.getElementsByTagName("item"));
}
const g = (item: Element, name: string): string | null => item.getElementsByTagNameNS(G, name)[0]?.textContent ?? null;
const text = (item: Element, name: string): string | null => item.getElementsByTagName(name)[0]?.textContent ?? null;

describe("product feed", () => {
  it("is valid XML with one item per product × size, grouped by product", async () => {
    const small = await h.size({ label: "Small", basePriceCents: 349_000 });
    const large = await h.size({ label: "Large", basePriceCents: 749_000 });
    const two = await h.product({ sizes: [{ sizeId: small, priceCents: 349_000 }, { sizeId: large, priceCents: 749_000 }] });
    const one = await h.product();
    const items = parse(await feedXml());
    expect(items).toHaveLength(3);
    expect(items.filter((i) => g(i, "item_group_id") === two.id)).toHaveLength(2);
    expect(items.filter((i) => g(i, "item_group_id") === one.id)).toHaveLength(1);
    const ids = items.map((i) => g(i, "id") ?? "");
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(50);
  });

  it("formats prices as '3490.00 LKR' from the pricing engine, with brand, condition and category", async () => {
    const small = await h.size({ label: "Small", basePriceCents: 349_000 });
    const p = await h.product({ sizes: [{ sizeId: small, priceCents: 349_000 }] });
    const [item] = parse(await feedXml());
    if (!item) throw new Error("no item");
    expect(g(item, "price")).toBe("3490.00 LKR");
    expect(g(item, "price")).toBe(feedPrice(unitPrice(349_000, 0, 0, null).price));
    expect(g(item, "sale_price")).toBeNull();
    expect(g(item, "availability")).toBe("in_stock");
    expect(g(item, "brand")).toBe("Secret Life");
    expect(g(item, "condition")).toBe("new");
    expect(g(item, "google_product_category")).toBe("Home & Garden > Decor > Picture Frames");
    expect(text(item, "link")).toBe(`${ORIGIN}/products/${p.slug}`);
    expect(g(item, "image_link")).toMatch(/^https:\/\/images\.secretlife\.test\//u);
    expect(item.getElementsByTagNameNS(G, "shipping")[0]?.textContent).toBe("LK400.00 LKR");
  });

  it("gives a discounted product its regular price plus sale_price and the sale's end", async () => {
    const small = await h.size({ label: "Small", basePriceCents: 349_000 });
    await h.product({ sizes: [{ sizeId: small, priceCents: 349_000 }], details: { discountPct: 20, discountEndsAt: "2026-12-31T18:30:00.000Z" } });
    const [item] = parse(await feedXml());
    if (!item) throw new Error("no item");
    expect(g(item, "price")).toBe("3490.00 LKR");
    expect(g(item, "sale_price")).toBe(feedPrice(unitPrice(349_000, 0, 0, 20).price));
    expect(g(item, "sale_price_effective_date")).toBe("2026-12-10T08:00:00.000Z/2026-12-31T18:30:00.000Z");
  });

  it("leaves out draft and archived products", async () => {
    const live = await h.product();
    await h.product({ status: "draft" });
    const archived = await h.product();
    await h.c.catalog.products.archive(h.owner, { id: archived.id });
    expect(parse(await feedXml()).map((i) => g(i, "item_group_id"))).toEqual([live.id]);
  });

  it("escapes special characters and strips characters XML can't carry", () => {
    const xml = productFeedXml({
      origin: ORIGIN, shopName: "Secret Life", delivery: { feeCents: 40_000, freeThresholdCents: 1_200_000 }, now: new Date("2026-12-10T08:00:00.000Z"),
      products: [productDto({ name: `Mum & Dad's "Best" <Frame>\u0007`, description: "Love & laughter </title> ]]>" })],
    });
    const [item] = parse(xml);
    if (!item) throw new Error("no item");
    expect(text(item, "title")).toBe(`Mum & Dad's "Best" <Frame> – Small (6 × 8 in)`);
    expect(text(item, "description")).toBe("Love & laughter </title> ]]>");
    expect(xml).not.toContain("\u0007");
  });

  it("is served as RSS with a 1-hour shared cache", async () => {
    seoPagesMock.feed.mockResolvedValue({ products: [productDto()], delivery: { feeCents: 40_000, freeThresholdCents: 1_200_000 }, shopName: "Secret Life", generatedAt: "2026-12-10T08:00:00.000Z" });
    const { GET, revalidate } = await import("@/app/feeds/products.xml/route");
    const response = await GET();
    expect(response.headers.get("Content-Type")).toBe("application/rss+xml; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=3600, s-maxage=3600, stale-while-revalidate=600");
    expect(revalidate).toBe(3600);
    expect(parse(await response.text())).toHaveLength(2);
  });
});
