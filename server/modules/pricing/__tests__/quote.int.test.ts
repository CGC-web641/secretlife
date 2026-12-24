import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { productSizes, settings } from "@/server/db/schema";
import { ValidationError } from "@/server/lib/errors";
import { createCatalogHarness, type CatalogHarness } from "@/server/modules/catalog/__tests__/catalog-harness";
import type { QuoteInput } from "@/shared/schemas/pricing";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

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

const quotes = () => h.c.pricing.quotes;

/** A product with one size (Rs 5,490) and one colour (+Rs 300), and ids to quote it. */
async function frame(o: { readonly discountPct?: number; readonly discountEndsAt?: string; readonly status?: "active" | "draft" } = {}) {
  const sizeId = await h.size();
  const colourId = await h.colour({ surchargeCents: 30_000 });
  const product = await h.product({
    sizes: [{ sizeId, priceCents: 549_000 }],
    colourIds: [colourId],
    ...(o.status ? { status: o.status } : {}),
    details: { discountPct: o.discountPct ?? null, discountEndsAt: o.discountEndsAt ?? null },
  });
  return { productId: product.id, sizeId, colourId };
}

const item = (ids: { productId: string; sizeId: string; colourId: string }, qty = 1) => ({ ...ids, qty });

async function rejection(input: QuoteInput): Promise<ValidationError> {
  const error = await quotes().quote(input).catch((e: unknown) => e);
  if (!(error instanceof ValidationError)) throw new Error(`expected a ValidationError, got ${String(error)}`);
  return error;
}

describe("quote", () => {
  it("prices a cart from the real catalogue rows", async () => {
    const ids = await frame();
    const q = await quotes().quote({ items: [item(ids, 2)] });

    expect(q.lines).toEqual([{ unitBaseCents: 579_000, unitDiscountCents: 0, unitPriceCents: 579_000, lineTotalCents: 1_158_000 }]);
    expect(q.lineDetails).toEqual([{ ...ids, frameTypeId: null, qty: 2, kind: "personalised", sizePriceCents: 549_000, colourSurchargeCents: 30_000, frameTypeCents: 0, discountPct: null }]);
    expect(q).toMatchObject({ subtotalCents: 1_158_000, shippingCents: 40_000, totalCents: 1_198_000 });
  });

  it("applies a running discount to size plus surcharge", async () => {
    const ids = await frame({ discountPct: 15 });
    const q = await quotes().quote({ items: [item(ids)] });
    expect(q.lines[0]).toMatchObject({ unitBaseCents: 579_000, unitPriceCents: 492_150 });
    expect(q.lineDetails[0]?.discountPct).toBe(15);
  });

  it("ignores a discount that has ended", async () => {
    const ids = await frame({ discountPct: 15, discountEndsAt: "2026-12-11T00:00:00.000Z" });
    h.c.ports.clock.set("2026-12-11T00:00:00.000Z");

    const q = await quotes().quote({ items: [item(ids)] });

    expect(q.lines[0]?.unitPriceCents).toBe(579_000);
    expect(q.lineDetails[0]?.discountPct).toBeNull();
  });

  it("reads the delivery fee and threshold from the settings table", async () => {
    const ids = await frame();
    await testDb.db.insert(settings).values([
      { key: "delivery_fee_cents", value: 55_000, updatedAt: new Date() },
      { key: "free_delivery_threshold_cents", value: 500_000, updatedAt: new Date() },
    ]);
    expect((await quotes().quote({ items: [item(ids)] })).shippingCents).toBe(0);
    await testDb.db.update(settings).set({ value: 9_000_000 }).where(eq(settings.key, "free_delivery_threshold_cents"));
    expect((await quotes().quote({ items: [item(ids)] })).shippingCents).toBe(55_000);
  });

  it("adds chosen extras at their current price", async () => {
    const ids = await frame();
    await h.c.settings.options.saveAddOn(h.owner, { code: "giftwrap", name: "Gift wrap", priceCents: 35_000 });

    const q = await quotes().quote({ items: [item(ids)], addOnCodes: ["giftwrap"] });

    expect(q.addOns).toEqual([{ id: expect.any(String), code: "giftwrap", name: "Gift wrap", priceCents: 35_000 }]);
    expect(q.totalCents).toBe(579_000 + 35_000 + 40_000);
  });

  it("rejects a size the product doesn't offer, on that item's path", async () => {
    const ids = await frame();
    const other = await h.size();
    const error = await rejection({ items: [item(ids), item({ ...ids, sizeId: other })] });
    expect(error.fieldErrors).toEqual({ "items.1.sizeId": ["This size is no longer available for this product."] });
  });

  it("rejects a size that was deactivated", async () => {
    const ids = await frame();
    await h.c.settings.options.saveSize(h.owner, { id: ids.sizeId, label: "Old", widthIn: 12, heightIn: 16, basePriceCents: 549_000, active: false });
    expect((await rejection({ items: [item(ids)] })).fieldErrors).toHaveProperty(["items.0.sizeId"]);
  });

  it("rejects an inactive colour", async () => {
    const ids = await frame();
    await h.c.settings.options.saveColour(h.owner, { id: ids.colourId, name: "Old colour", hex: "#000000", surchargeCents: 30_000, active: false });
    expect((await rejection({ items: [item(ids)] })).fieldErrors).toEqual({ "items.0.colourId": ["This frame colour is no longer available for this product."] });
  });

  it.each(["draft", "archived"] as const)("rejects a %s product", async (status) => {
    const ids = await frame();
    await h.c.catalog.products.setStatus(h.owner, { id: ids.productId, status });
    expect((await rejection({ items: [item(ids)] })).fieldErrors).toEqual({ "items.0.productId": ["This product is no longer available."] });
  });

  it("rejects an unknown product", async () => {
    const ids = await frame();
    const error = await rejection({ items: [item({ ...ids, productId: "00000000-0000-4000-8000-00000000abcd" })] });
    expect(error.fieldErrors).toHaveProperty(["items.0.productId"]);
  });

  it("rejects an unknown or inactive extra", async () => {
    const ids = await frame();
    await h.c.settings.options.saveAddOn(h.owner, { code: "express", name: "Express", priceCents: 150_000, active: false });
    const error = await rejection({ items: [item(ids)], addOnCodes: ["nope", "express"] });
    expect(error.fieldErrors).toEqual({ "addOnCodes.0": ["This extra is no longer available."], "addOnCodes.1": ["This extra is no longer available."] });
  });

  it("rejects unknown keys and quantities outside 1–10", async () => {
    const ids = await frame();
    await expect(quotes().quote({ items: [{ ...item(ids), price: 1 }] } as unknown as QuoteInput)).rejects.toBeInstanceOf(ValidationError);
    await expect(quotes().quote({ items: [item(ids, 11)] })).rejects.toBeInstanceOf(ValidationError);
    await expect(quotes().quote({ items: [] })).rejects.toBeInstanceOf(ValidationError);
  });

  it("reads prices through the caller's transaction (the same snapshot it will store)", async () => {
    const ids = await frame();
    const inside = await h.c.ports.tx.run(async (tx) => {
      await tx.update(productSizes).set({ priceCents: 600_000 }).where(eq(productSizes.productId, ids.productId));
      return quotes().quote({ items: [item(ids)] }, tx);
    });
    expect(inside.lines[0]?.unitBaseCents).toBe(630_000);
  });

  it("sees nothing a rolled-back transaction wrote", async () => {
    const ids = await frame();
    await h.c.ports.tx.run(async (tx) => {
      await tx.update(productSizes).set({ priceCents: 600_000 }).where(eq(productSizes.productId, ids.productId));
      throw new Error("roll back");
    }).catch(() => undefined);
    expect((await quotes().quote({ items: [item(ids)] })).lines[0]?.unitBaseCents).toBe(579_000);
  });
});
