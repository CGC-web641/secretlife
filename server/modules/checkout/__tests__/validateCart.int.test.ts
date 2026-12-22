import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { frameColours, frameSizes, products, productSizes } from "@/server/db/schema";
import { UnauthorizedError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { testRequestContext } from "@/tests/setup/test-container";
import { createCheckoutHarness, type CheckoutHarness } from "./checkout-harness";

let testDb: TestDb;
let h: CheckoutHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCheckoutHarness(testDb.db);
});

async function cartLine(options: { readonly photoSlots?: number; readonly photos?: number } = {}) {
  const { product, size, colour } = await h.product({ photoSlots: options.photoSlots ?? 1, priceCents: 549_000 });
  const photoUploadIds = await Promise.all(Array.from({ length: options.photos ?? 1 }, () => h.photo()));
  return { productId: product.id, sizeId: size.id, colourId: colour.id, qty: 1, photoUploadIds, shownUnitCents: 549_000 };
}

const validate = (items: unknown[]) => h.c.checkout.cart.validateCart(h.rc, { items });

describe("validateCart", () => {
  it("accepts a clean cart", async () => {
    expect(await validate([await cartLine()])).toEqual({ ok: true, lines: [{ index: 0, problems: [] }] });
  });

  it("reports missing photos, counting empty slots", async () => {
    const line = await cartLine({ photoSlots: 3, photos: 1 });
    const result = await validate([{ ...line, photoUploadIds: [...line.photoUploadIds, null] }]);
    expect(result).toEqual({ ok: false, lines: [{ index: 0, problems: [{ type: "missing_photos", missing: 2 }] }] });
  });

  it("reports a product that is no longer on sale", async () => {
    const line = await cartLine();
    await testDb.db.update(products).set({ status: "archived" }).where(eq(products.id, line.productId));
    const [first] = (await validate([line])).lines;
    expect(first?.problems).toEqual([expect.objectContaining({ type: "unavailable", field: "productId" })]);
  });

  it("reports an unavailable size or colour", async () => {
    const line = await cartLine();
    await testDb.db.update(frameSizes).set({ active: false }).where(eq(frameSizes.id, line.sizeId));
    await testDb.db.update(frameColours).set({ active: false }).where(eq(frameColours.id, line.colourId));
    const problems = (await validate([line])).lines[0]?.problems ?? [];
    expect(problems.map((p) => (p.type === "unavailable" ? p.field : p.type)).sort()).toEqual(["colourId", "sizeId"]);
  });

  it("reports a price change since the item was added", async () => {
    const line = await cartLine();
    await testDb.db.update(productSizes).set({ priceCents: 599_000 }).where(and(eq(productSizes.productId, line.productId), eq(productSizes.sizeId, line.sizeId)));
    expect((await validate([line])).lines[0]?.problems).toEqual([{ type: "price_changed", oldUnit: 549_000, newUnit: 599_000 }]);
  });

  it("checks each line on its own", async () => {
    const good = await cartLine();
    const bad = await cartLine({ photoSlots: 2, photos: 0 });
    const result = await validate([good, bad]);
    expect(result.ok).toBe(false);
    expect(result.lines.map((l) => l.problems.length)).toEqual([0, 1]);
  });

  it("needs a signed-in customer", async () => {
    const line = await cartLine();
    await expect(h.c.checkout.cart.validateCart(testRequestContext(), { items: [line] })).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("keeps no database counter per call: flood control is the edge limiter's (guide §10.6)", async () => {
    const line = await cartLine();
    for (let i = 0; i < 35; i++) await validate([line]);
    await expect(validate([line])).resolves.toBeDefined();
  });


  it("reports a sold-out item, and a quantity above what is left", async () => {
    const { product, size, colour } = await h.product({ kind: "wall_art", photoSlots: 0, textFields: [], name: "Sage Print", priceCents: 549_000, stockQuantity: 5, soldOut: true });
    const line = { productId: product.id, sizeId: size.id, colourId: colour.id, qty: 1, photoUploadIds: [], shownUnitCents: 549_000 };
    expect(await validate([line])).toEqual({ ok: false, lines: [{ index: 0, problems: [{ type: "sold_out" }] }] });
    const stock = (stockQuantity: number | null) => testDb.db.update(products).set({ soldOut: false, stockQuantity }).where(eq(products.id, product.id));
    await stock(0);
    expect((await validate([line])).lines[0]?.problems).toEqual([{ type: "sold_out" }]);
    await stock(3);
    expect((await validate([{ ...line, qty: 3 }])).ok).toBe(true);
    expect((await validate([{ ...line, qty: 4 }])).lines[0]?.problems).toEqual([{ type: "not_enough_stock", available: 3 }]);
    // Lines of the same print share its stock.
    expect((await validate([{ ...line, qty: 2 }, { ...line, qty: 2 }])).lines.map((l) => l.problems)).toEqual([[], [{ type: "not_enough_stock", available: 1 }]]);
    await stock(null);
    expect((await validate([{ ...line, qty: 10 }])).ok).toBe(true);
  });
});
