import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orderAddOns, settings } from "@/server/db/schema";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import { createCatalogHarness, type CatalogHarness } from "@/server/modules/catalog/__tests__/catalog-harness";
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

const options = () => h.c.settings.options;

async function fieldErrorsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(ValidationError);
  return Object.keys((error as ValidationError).fieldErrors ?? {}).sort();
}

describe("sizes, colours and add-ons", () => {
  it("creates, updates and lists each kind in order; the store sees only active ones", async () => {
    const small = await options().saveSize(h.owner, { label: "Small", widthIn: 6, heightIn: 8, basePriceCents: 249_000 });
    await options().saveSize(h.owner, { label: "A4", widthIn: 8.27, heightIn: 11.69, basePriceCents: 349_000, active: false });
    await options().saveSize(h.owner, { id: small.id, label: "Small", widthIn: 6, heightIn: 8, basePriceCents: 259_000 });
    const oak = await options().saveColour(h.owner, { name: "Natural Oak", hex: "#C49A6C", surchargeCents: 30_000 });
    await options().saveAddOn(h.owner, { code: "giftwrap", name: "Gift wrapping", description: "With a ribbon", priceCents: 45_000 });
    const admin = await options().listForAdmin(h.owner);
    expect(admin.sizes.map((s) => [s.label, s.widthIn, s.heightIn, s.basePriceCents, s.active])).toEqual([
      ["Small", 6, 8, 259_000, true],
      ["A4", 8.27, 11.69, 349_000, false],
    ]);
    expect(admin.colours).toEqual([{ id: oak.id, name: "Natural Oak", hex: "#c49a6c", surchargeCents: 30_000, active: true }]);
    expect(admin.addOns.map((a) => [a.code, a.description])).toEqual([["giftwrap", "With a ribbon"]]);
    const store = await options().getStoreOptions();
    expect(store.sizes.map((s) => s.label)).toEqual(["Small"]);
    expect(store.sizes[0]).not.toHaveProperty("active");
  });

  it("refuses a duplicate label, colour name or add-on code with a field error", async () => {
    await options().saveSize(h.owner, { label: "Small", widthIn: 6, heightIn: 8, basePriceCents: 249_000 });
    await options().saveColour(h.owner, { name: "Walnut", hex: "#6b4a33", surchargeCents: 0 });
    await options().saveAddOn(h.owner, { code: "express", name: "Express design", priceCents: 75_000 });
    expect(await fieldErrorsOf(options().saveSize(h.owner, { label: "Small", widthIn: 7, heightIn: 9, basePriceCents: 249_000 }))).toEqual(["label"]);
    expect(await fieldErrorsOf(options().saveColour(h.owner, { name: "Walnut", hex: "#000000", surchargeCents: 0 }))).toEqual(["name"]);
    expect(await fieldErrorsOf(options().saveAddOn(h.owner, { code: "express", name: "Other", priceCents: 10_000 }))).toEqual(["code"]);
  });

  it("validates hex colours and prices", async () => {
    expect(await fieldErrorsOf(options().saveColour(h.owner, { name: "Gold", hex: "gold", surchargeCents: 0 }))).toEqual(["hex"]);
    expect(await fieldErrorsOf(options().saveColour(h.owner, { name: "Gold", hex: "#c8a24", surchargeCents: 0 }))).toEqual(["hex"]);
    expect(await fieldErrorsOf(options().saveColour(h.owner, { name: "Gold", hex: "#c8a24a", surchargeCents: -1 }))).toEqual(["surchargeCents"]);
    expect(await fieldErrorsOf(options().saveSize(h.owner, { label: "Tiny", widthIn: 0, heightIn: 2, basePriceCents: 99 }))).toEqual(["basePriceCents", "widthIn"]);
    expect(await fieldErrorsOf(options().saveSize(h.owner, { label: "Odd", widthIn: 6.123, heightIn: 8, basePriceCents: 10_000_001 }))).toEqual(["basePriceCents", "widthIn"]);
    expect(await fieldErrorsOf(options().saveAddOn(h.owner, { code: "Gift Wrap", name: "Gift wrap", priceCents: 45_000.5 }))).toEqual(["code", "priceCents"]);
  });

  it("404s an update of an option that doesn't exist", async () => {
    await expect(options().saveColour(h.owner, { id: "0b8c6a2e-1f3d-4c5b-9a7e-2d4f6b8a0c1e", name: "Ghost", hex: "#ffffff", surchargeCents: 0 })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("deactivating and deleting", () => {
  it("allows deactivating a size active products use, and returns them as a warning", async () => {
    const size = await h.size({ label: "Medium" });
    const live = await h.product({ sizes: [{ sizeId: size, priceCents: 549_000 }], details: { name: "Live Frame" } });
    await h.product({ sizes: [{ sizeId: size, priceCents: 549_000 }], status: "draft" });
    const result = await options().saveSize(h.owner, { id: size, label: "Medium", widthIn: 12, heightIn: 16, basePriceCents: 549_000, active: false });
    expect(result.affectedProducts).toEqual([{ id: live.id, slug: live.slug, name: "Live Frame" }]);
    const again = await options().saveSize(h.owner, { id: size, label: "Medium", widthIn: 12, heightIn: 16, basePriceCents: 549_000, active: false });
    expect(again.affectedProducts).toEqual([]);
  });

  it("warns about active products when a colour is deactivated", async () => {
    const colour = await h.colour({ name: "Antique Gold" });
    const live = await h.product({ colourIds: [colour] });
    const result = await options().saveColour(h.owner, { id: colour, name: "Antique Gold", hex: "#c8a24a", surchargeCents: 60_000, active: false });
    expect(result.affectedProducts.map((p) => p.id)).toEqual([live.id]);
  });

  it("hard-deletes an unused option but refuses one a product or an order refers to (409)", async () => {
    const unused = await h.size({ label: "Unused" });
    const used = await h.size({ label: "Used" });
    await h.product({ sizes: [{ sizeId: used, priceCents: 300_000 }], status: "draft" });
    await options().deleteOption(h.owner, { kind: "size", id: unused });
    await expect(options().deleteOption(h.owner, { kind: "size", id: used })).rejects.toBeInstanceOf(ConflictError);
    await expect(options().deleteOption(h.owner, { kind: "size", id: unused })).rejects.toBeInstanceOf(NotFoundError);

    const colour = await h.colour();
    await h.product({ colourIds: [colour] });
    await expect(options().deleteOption(h.owner, { kind: "colour", id: colour })).rejects.toBeInstanceOf(ConflictError);

    const addOn = await options().saveAddOn(h.owner, { code: "giftwrap", name: "Gift wrapping", priceCents: 45_000 });
    const order = await h.f.makeOrder();
    await testDb.db.insert(orderAddOns).values({ id: h.c.ports.random.uuid(), orderId: order.id, addOnId: addOn.id, nameSnapshot: "Gift wrapping", priceCents: 45_000 });
    const error = await options().deleteOption(h.owner, { kind: "add_on", id: addOn.id }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).message).toContain("orders");
    expect((await options().listForAdmin(h.owner)).addOns).toHaveLength(1);
  });

  it("records an audit row with before and after for each write", async () => {
    const size = await h.size({ label: "Audited" });
    await options().saveSize(h.owner, { id: size, label: "Audited", widthIn: 12, heightIn: 16, basePriceCents: 600_000 });
    await options().deleteOption(h.owner, { kind: "size", id: size });
    const rows = (await h.auditRows()).filter((r) => r.entityId === size);
    expect(rows.map((r) => r.action).sort()).toEqual(["catalog.option.created", "catalog.option.deleted", "catalog.option.updated"]);
    const update = rows.find((r) => r.action === "catalog.option.updated");
    expect(update?.details).toMatchObject({ before: { basePriceCents: 549_000 }, after: { basePriceCents: 600_000 } });
  });
});

describe("delivery settings", () => {
  it("reads the delivery fee and free-delivery threshold from settings, with defaults", async () => {
    expect((await options().getStoreOptions()).delivery).toEqual({ feeCents: 40_000, freeThresholdCents: 1_200_000 });
    const now = h.c.ports.clock.now();
    await testDb.db.insert(settings).values([
      { key: "delivery_fee_cents", value: 45_000, updatedAt: now },
      { key: "free_delivery_threshold_cents", value: sql`'"not a number"'::jsonb`, updatedAt: now },
    ]);
    expect((await options().getStoreOptions()).delivery).toEqual({ feeCents: 45_000, freeThresholdCents: 1_200_000 });
  });
});
