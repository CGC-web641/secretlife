import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCatalogHarness, type CatalogHarness } from "./catalog-harness";

// Frame types (mats, glass, wood…): priced per size in "Sizes & Frames", ticked per product, and
// added to the unit price. A product that offers any needs one picked, at a size it comes in.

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

const options = () => h.c.settings.options;
const quotes = () => h.c.pricing.quotes;
const errorOf = (promise: Promise<unknown>) => promise.then(() => null, (e: unknown) => e);

/** Small (Rs 3,000) and Large (Rs 6,000), one colour (+Rs 0), and the product's ids. */
async function framedProduct(frameTypeIds: (sizes: { small: string; large: string }) => Promise<string[]>) {
  const small = await h.size({ label: "Small" });
  const large = await h.size({ label: "Large" });
  const colourId = await h.colour();
  const ids = await frameTypeIds({ small, large });
  const product = await h.product({ sizes: [{ sizeId: small, priceCents: 300_000 }, { sizeId: large, priceCents: 600_000 }], colourIds: [colourId], frameTypeIds: ids });
  return { ...product, small, large, colourId };
}

describe("Sizes & Frames: frame types", () => {
  it("saves a frame type with a price per size and lists it for staff", async () => {
    const small = await h.size({ label: "Small" });
    const large = await h.size({ label: "Large" });
    const id = await h.frameType([{ sizeId: small, priceCents: 50_000 }, { sizeId: large, priceCents: 120_000 }], { name: "Glass", description: "Clear glass front" });
    const { frameTypes } = await options().listForAdmin(h.designer);
    expect(frameTypes).toEqual([{ id, name: "Glass", description: "Clear glass front", active: true, prices: [{ sizeId: small, priceCents: 50_000 }, { sizeId: large, priceCents: 120_000 }] }]);
  });

  it("replaces the prices on update, so a size left out no longer offers the type", async () => {
    const small = await h.size();
    const large = await h.size();
    const id = await h.frameType([{ sizeId: small, priceCents: 50_000 }, { sizeId: large, priceCents: 120_000 }], { name: "Wood" });
    await options().saveFrameType(h.owner, { id, name: "Wood", prices: [{ sizeId: large, priceCents: 150_000 }] });
    expect((await options().listForAdmin(h.owner)).frameTypes[0]?.prices).toEqual([{ sizeId: large, priceCents: 150_000 }]);
  });

  it("refuses a duplicate name, a size that doesn't exist, and a designer", async () => {
    const size = await h.size();
    await h.frameType([{ sizeId: size, priceCents: 0 }], { name: "Mats" });
    const clash = await errorOf(options().saveFrameType(h.owner, { name: "Mats", prices: [] }));
    expect(clash instanceof ValidationError && clash.fieldErrors).toEqual({ name: ["Another frame type already has this name."] });
    const unknown = await errorOf(options().saveFrameType(h.owner, { name: "Glass", prices: [{ sizeId: "00000000-0000-4000-8000-000000000000", priceCents: 100 }] }));
    expect(unknown instanceof ValidationError && Object.keys(unknown.fieldErrors ?? {})).toEqual(["prices.0.sizeId"]);
    await expect(options().saveFrameType(h.designer, { name: "Glass", prices: [] })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("won't delete a frame type a product offers, and warns when deactivating it hides it from live products", async () => {
    const p = await framedProduct(async ({ small }) => [await h.frameType([{ sizeId: small, priceCents: 0 }], { name: "Standard" })]);
    const [typeId] = (await h.adminProduct(p.id)).frameTypeIds;
    if (!typeId) throw new Error("expected a frame type");
    await expect(options().deleteOption(h.owner, { kind: "frame_type", id: typeId })).rejects.toBeInstanceOf(ConflictError);
    const result = await options().saveFrameType(h.owner, { id: typeId, name: "Standard", prices: [{ sizeId: p.small, priceCents: 0 }], active: false });
    expect(result.affectedProducts.map((a) => a.id)).toEqual([p.id]);
  });
});

describe("product page and cards", () => {
  it("offers only priced frame types and the sizes they come in, and the From price includes the cheapest", async () => {
    const p = await framedProduct(async ({ small, large }) => [
      await h.frameType([{ sizeId: large, priceCents: 90_000 }], { name: "Glass" }),
      await h.frameType([{ sizeId: large, priceCents: 40_000 }], { name: "Mats" }),
      await h.frameType([], { name: "Unpriced" }),
      await h.frameType([{ sizeId: small, priceCents: 10_000 }], { name: "Retired", active: false }),
    ]);
    const found = await h.c.catalog.public.getProductBySlug(p.slug);
    if (!("product" in found)) throw new Error("expected the product");
    // Small has no active, priced frame type, so it can't be bought; Unpriced and Retired aren't offered.
    expect(found.product.sizes.map((s) => s.label)).toEqual(["Large"]);
    expect(found.product.frameTypes.map((t) => [t.name, t.prices])).toEqual([["Glass", [{ sizeId: p.large, priceCents: 90_000 }]], ["Mats", [{ sizeId: p.large, priceCents: 40_000 }]]]);
    expect(found.product.priceRange).toEqual({ lowCents: 640_000, highCents: 690_000 });
    const card = (await h.c.catalog.public.listProducts()).items.find((c) => c.id === p.id);
    expect(card?.fromPriceCents).toBe(640_000);
  });

  it("keeps a product without frame types as before", async () => {
    const p = await framedProduct(async () => []);
    const found = await h.c.catalog.public.getProductBySlug(p.slug);
    expect("product" in found && [found.product.frameTypes, found.product.sizes.length]).toEqual([[], 2]);
  });
});

describe("quote", () => {
  it("adds the chosen frame type's price at the chosen size", async () => {
    let glass = "";
    const p = await framedProduct(async ({ small, large }) => [(glass = await h.frameType([{ sizeId: small, priceCents: 50_000 }, { sizeId: large, priceCents: 120_000 }], { name: "Glass" }))]);
    const q = await quotes().quote({ items: [{ productId: p.id, sizeId: p.large, colourId: p.colourId, frameTypeId: glass, qty: 2 }] });
    expect(q.lines[0]).toMatchObject({ unitPriceCents: 720_000, lineTotalCents: 1_440_000 });
    expect(q.lineDetails[0]?.frameTypeCents).toBe(120_000);
  });

  it("asks for a frame type when the product offers some, and refuses one it doesn't offer in that size", async () => {
    let mats = "";
    const p = await framedProduct(async ({ large }) => [(mats = await h.frameType([{ sizeId: large, priceCents: 40_000 }], { name: "Mats" }))]);
    const missing = await errorOf(quotes().quote({ items: [{ productId: p.id, sizeId: p.large, colourId: p.colourId, qty: 1 }] }));
    expect(missing instanceof ValidationError && missing.fieldErrors).toEqual({ "items.0.frameTypeId": ["Choose a frame type."] });
    const wrongSize = await errorOf(quotes().quote({ items: [{ productId: p.id, sizeId: p.small, colourId: p.colourId, frameTypeId: mats, qty: 1 }] }));
    expect(wrongSize instanceof ValidationError && wrongSize.fieldErrors).toEqual({ "items.0.frameTypeId": ["This frame type is no longer available in this size. Please choose another."] });
  });

  it("refuses a frame type on a product that offers none", async () => {
    const size = await h.size();
    const stray = await h.frameType([{ sizeId: size, priceCents: 100 }]);
    const p = await framedProduct(async () => []);
    const error = await errorOf(quotes().quote({ items: [{ productId: p.id, sizeId: p.small, colourId: p.colourId, frameTypeId: stray, qty: 1 }] }));
    expect(error instanceof ValidationError && Object.keys(error.fieldErrors ?? {})).toEqual(["items.0.frameTypeId"]);
  });
});
