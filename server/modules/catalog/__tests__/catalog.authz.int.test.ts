import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCatalogHarness, LONG_DESCRIPTION, type CatalogHarness } from "./catalog-harness";

// Prompt 04 authz matrix: every catalogue and options write is owner-only (designer 403,
// anonymous and customers 401); admin lists are owner + designer; public reads need no actor.

let testDb: TestDb;
let h: CatalogHarness;
let ids: { product: string; category: string; emptyCategory: string; size: string };

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCatalogHarness(testDb.db);
  const category = await h.category({ slug: "birthday" });
  const product = await h.product({ categoryIds: [category.id], details: { slug: "classic" } });
  ids = { product: product.id, category: category.id, emptyCategory: (await h.category({ slug: "empty-one" })).id, size: await h.size() };
});

const details = { name: "New Frame", slug: "new-frame", kind: "personalised", description: LONG_DESCRIPTION, photoSlots: 1 } as const;

const WRITES: [string, (rc: RequestContext) => Promise<unknown>][] = [
  ["categories.create", (rc) => h.c.catalog.categories.create(rc, { name: "Wedding", slug: "wedding", type: "occasion", description: "Frames for weddings." })],
  ["categories.update", (rc) => h.c.catalog.categories.update(rc, { id: ids.category, name: "Birthday", slug: "birthdays", type: "occasion", description: "Frames." })],
  ["categories.reorder", (rc) => h.c.catalog.categories.reorder(rc, { ids: [ids.category, ids.emptyCategory] })],
  ["categories.setVisibility", (rc) => h.c.catalog.categories.setVisibility(rc, { id: ids.category, visible: false })],
  ["categories.setFeatured", (rc) => h.c.catalog.categories.setFeatured(rc, { id: ids.category, featured: true })],
  ["categories.delete", (rc) => h.c.catalog.categories.delete(rc, { id: ids.emptyCategory })],
  ["products.create", (rc) => h.c.catalog.products.create(rc, details)],
  ["products.update", (rc) => h.c.catalog.products.update(rc, { id: ids.product, details })],
  ["products.save", (rc) => h.c.catalog.products.save(rc, { details })],
  ["products.setStatus", (rc) => h.c.catalog.products.setStatus(rc, { id: ids.product, status: "draft" })],
  ["products.archive", (rc) => h.c.catalog.products.archive(rc, { id: ids.product })],
  ["products.duplicate", (rc) => h.c.catalog.products.duplicate(rc, { id: ids.product })],
  ["productLinks.setImages", (rc) => h.c.catalog.productLinks.setImages(rc, { productId: ids.product, images: [] })],
  ["productLinks.setSizes", (rc) => h.c.catalog.productLinks.setSizes(rc, { productId: ids.product, sizes: [] })],
  ["productLinks.setColours", (rc) => h.c.catalog.productLinks.setColours(rc, { productId: ids.product, colourIds: [] })],
  ["productLinks.setCategories", (rc) => h.c.catalog.productLinks.setCategories(rc, { productId: ids.product, categoryIds: [] })],
  ["options.saveSize", (rc) => h.c.settings.options.saveSize(rc, { label: "Huge", widthIn: 30, heightIn: 40, basePriceCents: 1_500_000 })],
  ["options.saveColour", (rc) => h.c.settings.options.saveColour(rc, { name: "Silver", hex: "#c0c0c0", surchargeCents: 0 })],
  ["options.saveAddOn", (rc) => h.c.settings.options.saveAddOn(rc, { code: "card", name: "Card", priceCents: 20_000 })],
  ["options.deleteOption", (rc) => h.c.settings.options.deleteOption(rc, { kind: "size", id: ids.size })],
];

const READS: [string, (rc: RequestContext) => Promise<unknown>][] = [
  ["categories.list", (rc) => h.c.catalog.categories.list(rc)],
  ["products.list", (rc) => h.c.catalog.products.list(rc)],
  ["products.imageLibrary", (rc) => h.c.catalog.products.imageLibrary(rc)],
  ["options.listForAdmin", (rc) => h.c.settings.options.listForAdmin(rc)],
];

const customer = (): RequestContext => h.rc({ type: "customer", id: "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b" as CustomerId, verified: true });

describe("catalogue writes", () => {
  it.each(WRITES)("%s: designer gets 403 and nothing changes", async (_name, call) => {
    const before = JSON.stringify([await h.c.catalog.products.list(h.owner), await h.c.catalog.categories.list(h.owner), await h.c.settings.options.listForAdmin(h.owner)]);
    await expect(call(h.designer)).rejects.toBeInstanceOf(ForbiddenError);
    const after = JSON.stringify([await h.c.catalog.products.list(h.owner), await h.c.catalog.categories.list(h.owner), await h.c.settings.options.listForAdmin(h.owner)]);
    expect(after).toBe(before);
    expect((await h.auditRows()).at(-1)?.action).toBe("authz.denied");
  });

  it.each(WRITES)("%s: anonymous and customers get 401", async (_name, call) => {
    await expect(call(h.anonymous)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(call(customer())).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it.each(WRITES)("%s: the owner may", async (_name, call) => {
    await expect(call(h.owner)).resolves.not.toThrow();
  });
});

describe("admin lists", () => {
  it.each(READS)("%s: owner and designer may read, anonymous gets 401", async (_name, call) => {
    await expect(call(h.owner)).resolves.toBeDefined();
    await expect(call(h.designer)).resolves.toBeDefined();
    await expect(call(h.anonymous)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(call(customer())).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

describe("public reads", () => {
  it("work without any actor", async () => {
    const pub = h.c.catalog.public;
    expect((await pub.listCategories()).map((c) => c.slug)).toEqual(["birthday", "empty-one"]);
    expect("product" in (await pub.getProductBySlug("classic"))).toBe(true);
    expect("category" in (await pub.getCategoryBySlug("birthday"))).toBe(true);
    expect((await pub.listProducts()).items).toHaveLength(1);
    expect(await pub.relatedProducts(ids.product)).toEqual([]);
    expect((await pub.getStoreOptions()).sizes.length).toBeGreaterThan(0);
  });
});
