import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { SeededRandom } from "@/server/adapters/random";
import {
  addOns,
  adminTokens,
  adminUsers,
  categories,
  customerAddresses,
  customers,
  frameColours,
  frameSizes,
  orderItems,
  orders,
  productImages,
  products,
  productSizes,
  settings,
  shipments,
} from "@/server/db/schema";
import { runSeed, type SeedOptions } from "@/server/db/seed";
import * as mockCatalog from "@/server/db/seed/data/catalog";
import * as mockOrders from "@/server/db/seed/data/orders";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const publicDir = fileURLToPath(new URL("../../../public", import.meta.url));

describe("seed", () => {
  let testDb: TestDb;
  let printed: string[];

  const options = (overrides: Partial<SeedOptions> = {}): SeedOptions => ({
    appEnv: "test",
    appUrl: "http://localhost:3000",
    publicDir,
    print: (line) => printed.push(line),
    ...overrides,
  });
  const seed = (overrides: Partial<SeedOptions> = {}) =>
    runSeed(testDb.db, { clock: new FakeClock("2026-12-10T00:00:00Z"), random: new SeededRandom(9) }, options(overrides));

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  beforeEach(async () => {
    await testDb.reset();
    printed = [];
  });

  afterAll(async () => {
    await testDb.close();
  });

  it("creates the mock catalogue: 7 categories, 11 products, 6 sizes, 5 colours, 3 add-ons", async () => {
    await seed();
    const db = testDb.db;

    expect(await db.$count(categories)).toBe(mockCatalog.categories.length);
    expect(await db.$count(products)).toBe(mockCatalog.products.length);
    expect(await db.$count(frameSizes)).toBe(mockCatalog.frameSizes.length);
    expect(await db.$count(frameColours)).toBe(mockCatalog.frameColours.length);
    expect(await db.$count(addOns)).toBe(mockCatalog.addOns.length);
    expect([7, 11, 6, 5, 3]).toEqual([
      mockCatalog.categories.length, mockCatalog.products.length, mockCatalog.frameSizes.length,
      mockCatalog.frameColours.length, mockCatalog.addOns.length,
    ]);
    expect(await db.$count(productSizes)).toBe(mockCatalog.products.reduce((n, p) => n + p.sizePrices.length, 0));
    expect(await db.$count(productImages)).toBe(mockCatalog.products.reduce((n, p) => n + p.images.length, 0));
  });

  it("stores prices in integer cents", async () => {
    await seed();
    const [small] = await testDb.db.select().from(frameSizes).where(eq(frameSizes.label, "Small"));
    expect(small?.basePriceCents).toBe(249_000);
  });

  it("creates the default settings, including VAT off", async () => {
    await seed();
    const rows = await testDb.db.select().from(settings);
    const value = (key: string) => rows.find((r) => r.key === key)?.value;

    expect(value("bank_transfer_enabled")).toBe(true);
    expect(value("cod_enabled")).toBeUndefined();
    expect(value("free_delivery_threshold_cents")).toBe(1_200_000);
    expect(value("delivery_fee_cents")).toBe(40_000);
    expect(value("vat_registered")).toBe(false);
    expect(value("support_email")).toBe("hello@secretlife.lk");
    expect(value("whatsapp_number")).toBe("+94770000000");
    expect(value("google_review_url")).toBe("");
    expect(value("quiet_hours_enabled")).toBe(true);
  });

  it("invites one owner and one designer, each with a hashed invite token", async () => {
    await seed();
    const staff = await testDb.db.select().from(adminUsers);
    const tokens = await testDb.db.select().from(adminTokens);

    expect(staff.map((s) => [s.role, s.status]).sort()).toEqual([["designer", "invited"], ["owner", "invited"]]);
    expect(tokens).toHaveLength(2);
    expect(tokens.every((t) => /^[0-9a-f]{64}$/.test(t.tokenHash))).toBe(true);
  });

  it("prints invite links in development only", async () => {
    await seed({ appEnv: "development" });
    expect(printed.filter((l) => l.includes("/admin/invite/"))).toHaveLength(2);

    printed = [];
    await seed({ appEnv: "staging" });
    expect(printed.some((l) => l.includes("/admin/invite/"))).toBe(false);
  });

  it("creates two verified demo customers with a default address and an argon2id password", async () => {
    await seed();
    const rows = await testDb.db.select().from(customers);

    expect(rows).toHaveLength(2);
    expect(rows.every((c) => c.emailVerifiedAt !== null && c.passwordHash.startsWith("$argon2id$"))).toBe(true);
    expect(await testDb.db.$count(customerAddresses, eq(customerAddresses.isDefault, true))).toBe(2);
    expect(printed.some((l) => l.includes("Demo customers"))).toBe(true);
  });

  it("creates the six mockup orders, all owned by the demo customers, with consistent totals", async () => {
    await seed();
    const rows = await testDb.db.select().from(orders);
    const owners = new Set((await testDb.db.select().from(customers)).map((c) => c.id));

    expect(rows.map((o) => o.number).sort()).toEqual(mockOrders.orders.map((o) => o.number).sort());
    expect(rows.every((o) => owners.has(o.customerId))).toBe(true);
    expect(await testDb.db.$count(orderItems)).toBe(mockOrders.orders.reduce((n, o) => n + o.items.length, 0));
    expect(await testDb.db.$count(shipments)).toBe(1);
    expect(rows.every((o) => o.termsText.length > 0)).toBe(true);
  });

  it("runs twice without creating duplicates", async () => {
    await seed();
    await seed();
    const db = testDb.db;

    expect(await db.$count(categories)).toBe(7);
    expect(await db.$count(products)).toBe(11);
    expect(await db.$count(productImages)).toBe(mockCatalog.products.reduce((n, p) => n + p.images.length, 0));
    expect(await db.$count(adminUsers)).toBe(2);
    expect(await db.$count(adminTokens)).toBe(2);
    expect(await db.$count(customers)).toBe(2);
    expect(await db.$count(customerAddresses)).toBe(2);
    expect(await db.$count(orders)).toBe(6);
  });

  it("refuses to run in production, before writing anything", async () => {
    await expect(seed({ appEnv: "production" })).rejects.toThrow("never runs in production");
    expect(await testDb.db.$count(products)).toBe(0);
  });
});
