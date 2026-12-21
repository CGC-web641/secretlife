import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { products as productsTable } from "@/server/db/schema";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { categoryFieldsOf, createCatalogHarness, detailsOf, LONG_DESCRIPTION, type CatalogHarness } from "./catalog-harness";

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

const products = () => h.c.catalog.products;
const links = () => h.c.catalog.productLinks;
const categories = () => h.c.catalog.categories;

async function fieldErrorsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(ValidationError);
  return Object.keys((error as ValidationError).fieldErrors ?? {}).sort();
}

describe("categories", () => {
  it("lets the owner create, edit, reorder, hide and feature categories", async () => {
    const a = await h.category({ slug: "birthday", name: "Birthday" });
    const b = await h.category({ slug: "wedding", name: "Wedding", featured: true });
    await categories().update(h.owner, { ...categoryFieldsOf(await h.adminCategory(a.id)), name: "Birthdays", seoTitle: "  " });
    await categories().reorder(h.owner, { ids: [b.id, a.id] });
    await categories().setVisibility(h.owner, { id: b.id, visible: false });
    const list = await categories().list(h.owner);
    expect(list.map((c) => [c.slug, c.name, c.visible, c.featured, c.seoTitle])).toEqual([
      ["wedding", "Wedding", false, false, null],
      ["birthday", "Birthdays", true, false, null],
    ]);
    await expect(categories().setFeatured(h.owner, { id: b.id, featured: true })).rejects.toBeInstanceOf(ValidationError);
    await categories().setFeatured(h.owner, { id: a.id, featured: true });
    expect((await h.adminCategory(a.id)).featured).toBe(true);
  });

  it("refuses a slug another category uses, and a reorder that misses a category", async () => {
    const a = await h.category({ slug: "birthday" });
    await h.category({ slug: "wedding" });
    expect(await fieldErrorsOf(h.category({ slug: "birthday" }))).toEqual(["slug"]);
    expect(await fieldErrorsOf(categories().update(h.owner, { ...categoryFieldsOf(await h.adminCategory(a.id)), slug: "wedding" }))).toEqual(["slug"]);
    await expect(categories().reorder(h.owner, { ids: [a.id] })).rejects.toBeInstanceOf(ValidationError);
  });

  it("uses a verified catalogue image as the cover and refuses customer photos", async () => {
    const cover = await h.image();
    const created = await h.category({ imageUploadId: cover });
    expect((await h.adminCategory(created.id)).imageUrl).toMatch(/^https:\/\/images\.secretlife\.test\/catalog\//);
    expect(await fieldErrorsOf(h.category({ imageUploadId: await h.image({ purpose: "photo" }) }))).toEqual(["imageUploadId"]);
  });

  it("deletes an empty category but refuses one with products (409, with the count)", async () => {
    const empty = await h.category();
    const used = await h.category({ name: "Graduation" });
    await h.product({ categoryIds: [used.id] });
    await h.product({ categoryIds: [used.id], status: "draft" });
    await categories().delete(h.owner, { id: empty.id });
    const error = await categories().delete(h.owner, { id: used.id }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).message).toContain("2 products");
    await expect(categories().delete(h.owner, { id: empty.id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("redirects a visible category's old slug, but not a hidden one's", async () => {
    const live = await h.category({ slug: "anniversary" });
    const hidden = await h.category({ slug: "draft-occasion", visible: false });
    const renamed = await categories().update(h.owner, { ...categoryFieldsOf(await h.adminCategory(live.id)), slug: "anniversaries" });
    await categories().update(h.owner, { ...categoryFieldsOf(await h.adminCategory(hidden.id)), slug: "other-occasion" });
    expect(renamed.redirectedFrom).toBe("anniversary");
    expect(await h.redirects()).toEqual([{ entity: "category", oldSlug: "anniversary", newSlug: "anniversaries" }]);
  });
});

describe("products", () => {
  it("creates a draft, edits it, publishes it and archives it", async () => {
    const created = await products().create(h.owner, { name: "Birthday Frame", slug: "birthday-frame", kind: "personalised", description: "Short for now", photoSlots: 1 });
    expect(created.status).toBe("draft");
    await products().update(h.owner, { id: created.id, details: { ...detailsOf(await h.adminProduct(created.id)), description: LONG_DESCRIPTION, included: ["Free proof", ""] } });
    await links().setSizes(h.owner, { productId: created.id, sizes: [{ sizeId: await h.size(), priceCents: 349_000 }] });
    await links().setColours(h.owner, { productId: created.id, colourIds: [await h.colour()] });
    await links().setImages(h.owner, { productId: created.id, images: [{ uploadId: await h.image(), alt: "Birthday frame on a shelf" }] });
    await products().setStatus(h.owner, { id: created.id, status: "active" });
    let p = await h.adminProduct(created.id);
    expect([p.status, p.included, p.sizes[0]?.priceCents, p.images[0]?.alt]).toEqual(["active", ["Free proof"], 349_000, "Birthday frame on a shelf"]);
    await products().archive(h.owner, { id: created.id });
    p = await h.adminProduct(created.id);
    expect(p.status).toBe("archived");
  });

  it("won't publish without an image, a size, a colour and a long enough description", async () => {
    const draft = await products().create(h.owner, { name: "Unfinished", slug: "unfinished", kind: "personalised", description: "Too short", photoSlots: 1 });
    expect(await fieldErrorsOf(products().setStatus(h.owner, { id: draft.id, status: "active" }))).toEqual(["colourIds", "details.description", "images", "sizes"]);
    expect((await h.adminProduct(draft.id)).status).toBe("draft");
  });

  it("saves nothing when the form's publish fails", async () => {
    const before = (await products().list(h.owner)).length;
    const attempt = products().save(h.owner, { status: "active", details: { name: "Half Done", slug: "half-done", kind: "personalised", description: LONG_DESCRIPTION, photoSlots: 2 } });
    expect(await fieldErrorsOf(attempt)).toEqual(["colourIds", "images", "sizes"]);
    expect(await products().list(h.owner)).toHaveLength(before);
  });

  it("accepts every image the library offers, including ones uploaded on the Categories page", async () => {
    // Regression: the library listed category images, but saving a product refused them.
    const p = await h.product();
    const uploadId = await h.image({ purpose: "category_image" });
    expect((await products().imageLibrary(h.owner)).map((i) => i.uploadId)).toContain(uploadId);
    await links().setImages(h.owner, { productId: p.id, images: [{ uploadId, alt: "Unicorn print" }] });
    expect((await h.adminProduct(p.id)).images.map((i) => i.uploadId)).toEqual([uploadId]);
  });

  it("accepts only verified catalogue images", async () => {
    const p = await h.product();
    const images = [
      { uploadId: await h.image({ status: "pending" }), alt: "Pending image" },
      { uploadId: await h.image({ purpose: "photo" }), alt: "Customer photo" },
      { uploadId: await h.image({ status: "deleted" }), alt: "Deleted image" },
      { uploadId: await h.image(), alt: "Good image" },
    ];
    expect(await fieldErrorsOf(links().setImages(h.owner, { productId: p.id, images }))).toEqual(["images.0.uploadId", "images.1.uploadId", "images.2.uploadId"]);
    expect((await h.adminProduct(p.id)).images.map((i) => i.alt)).toEqual(["A frame on a wall"]);
  });

  it("refuses unknown sizes, colours and occasions and a slug another product uses", async () => {
    const p = await h.product();
    const other = await h.product();
    const ghost = "0b8c6a2e-1f3d-4c5b-9a7e-2d4f6b8a0c1e";
    expect(await fieldErrorsOf(links().setSizes(h.owner, { productId: p.id, sizes: [{ sizeId: ghost, priceCents: 100_000 }] }))).toEqual(["sizes"]);
    expect(await fieldErrorsOf(links().setColours(h.owner, { productId: p.id, colourIds: [ghost] }))).toEqual(["colourIds"]);
    expect(await fieldErrorsOf(links().setCategories(h.owner, { productId: p.id, categoryIds: [ghost] }))).toEqual(["categoryIds"]);
    expect(await fieldErrorsOf(products().update(h.owner, { id: p.id, details: { ...detailsOf(await h.adminProduct(p.id)), slug: other.slug } }))).toEqual(["details.slug"]);
    await expect(products().update(h.owner, { id: ghost, details: detailsOf(await h.adminProduct(p.id)) })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("creates a redirect for a live product's slug change and collapses chains; drafts get none", async () => {
    const live = await h.product({ details: { slug: "classic" } });
    const draft = await h.product({ status: "draft", details: { slug: "draft-frame" } });
    const rename = (id: string, slug: string) => h.adminProduct(id).then((p) => products().update(h.owner, { id, details: { ...detailsOf(p), slug } }));
    expect((await rename(live.id, "classic-two")).redirectedFrom).toBe("classic");
    await rename(live.id, "classic-three");
    await rename(draft.id, "draft-frame-two");
    expect(await h.redirects()).toEqual([
      { entity: "product", oldSlug: "classic", newSlug: "classic-three" },
      { entity: "product", oldSlug: "classic-two", newSlug: "classic-three" },
    ]);
  });

  it("stops redirecting a slug once a product uses it again", async () => {
    const p = await h.product({ details: { slug: "first" } });
    const rename = (slug: string) => h.adminProduct(p.id).then((x) => products().update(h.owner, { id: p.id, details: { ...detailsOf(x), slug } }));
    await rename("second");
    await rename("first");
    expect(await h.redirects()).toEqual([{ entity: "product", oldSlug: "second", newSlug: "first" }]);
  });

  it("duplicates a product as a draft with its links and a free slug", async () => {
    const cat = await h.category();
    const source = await h.product({ categoryIds: [cat.id], details: { slug: "family-frame", name: "Family Frame" } });
    const first = await products().duplicate(h.owner, { id: source.id });
    const second = await products().duplicate(h.owner, { id: source.id });
    expect([first.slug, second.slug]).toEqual(["family-frame-copy", "family-frame-copy-2"]);
    const copy = await h.adminProduct(first.id);
    const original = await h.adminProduct(source.id);
    expect([copy.status, copy.name, copy.categoryIds, copy.sizes, copy.colourIds, copy.images.map((i) => i.uploadId)]).toEqual([
      "draft", "Family Frame (copy)", original.categoryIds, original.sizes, original.colourIds, original.images.map((i) => i.uploadId),
    ]);
  });

  it("keeps the owner's sold-out label and quantity apart, and starts a copy without stock", async () => {
    const p = await h.product({ details: { kind: "wall_art", photoSlots: 0, stockQuantity: 7 } });
    const stock = async (id: string) => h.adminProduct(id).then((x) => [x.stockQuantity, x.soldOut]);
    expect(await stock(p.id)).toEqual([7, false]);
    await products().update(h.owner, { id: p.id, details: { ...detailsOf(await h.adminProduct(p.id)), soldOut: true } });
    expect(await stock(p.id)).toEqual([7, true]);
    expect(await stock((await products().duplicate(h.owner, { id: p.id })).id)).toEqual([null, false]);
  });

  it("keeps the stock an order changed while the form was open, unless the owner typed a new number", async () => {
    const p = await h.product({ details: { kind: "wall_art", photoSlots: 0, stockQuantity: 7 } });
    const opened = detailsOf(await h.adminProduct(p.id));
    await testDb.db.update(productsTable).set({ stockQuantity: 4 }).where(eq(productsTable.id, p.id));
    const left = async () => (await h.adminProduct(p.id)).stockQuantity;
    await products().save(h.owner, { id: p.id, details: { ...opened, name: "New name" }, stockQuantityWas: 7 });
    expect(await left()).toBe(4);
    await products().save(h.owner, { id: p.id, details: { ...opened, stockQuantity: 20 }, stockQuantityWas: 7 });
    expect(await left()).toBe(20);
  });

  it("returns verified catalogue images for the picker", async () => {
    const good = await h.image();
    await h.image({ status: "pending" });
    await h.image({ purpose: "photo" });
    expect((await products().imageLibrary(h.owner)).map((i) => i.uploadId)).toEqual([good]);
  });
});

describe("audit", () => {
  it("records every catalogue write with before and after", async () => {
    const cat = await h.category({ slug: "birthday" });
    const p = await h.product({ categoryIds: [cat.id] });
    await products().update(h.owner, { id: p.id, details: { ...detailsOf(await h.adminProduct(p.id)), name: "Renamed Frame" } });
    await links().setColours(h.owner, { productId: p.id, colourIds: [await h.colour()] });
    await products().setStatus(h.owner, { id: p.id, status: "draft" });
    await categories().setVisibility(h.owner, { id: cat.id, visible: false });
    const rows = await h.auditRows();
    const actions = rows.map((r) => r.action);
    for (const action of ["catalog.category.created", "catalog.product.created", "catalog.product.updated", "catalog.product.colours_set", "catalog.product.status_changed", "catalog.category.visibility_changed"]) {
      expect(actions).toContain(action);
    }
    const update = rows.find((r) => r.action === "catalog.product.updated" && r.entityId === p.id);
    expect(update?.details).toMatchObject({ before: { name: "Classic Photo Frame" }, after: { name: "Renamed Frame" } });
    const status = rows.find((r) => r.action === "catalog.product.status_changed");
    expect(status?.details).toEqual({ before: "active", after: "draft" });
  });
});
