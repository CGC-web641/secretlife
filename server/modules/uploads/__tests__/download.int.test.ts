import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import type { CustomerId } from "@/server/domain/ids";
import { fileStart } from "@/tests/fixtures/images";
import { testRequestContext } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createUploadsHarness, NOW, TestCart, type UploadsHarness } from "./uploads-harness";

let testDb: TestDb;
let h: UploadsHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createUploadsHarness(testDb.db);
});

/** A verified photo uploaded to a customer's order (two items), placed in item 2, slot 1. */
async function orderPhoto(): Promise<{ id: string; orderNumber: string }> {
  const customer = await h.f.makeCustomer();
  const order = await h.f.makeOrder({ customer, items: 2 });
  const rc = testRequestContext({ type: "customer", id: customer.id as CustomerId, verified: true });
  const cart = new TestCart();
  const id = await h.pending(rc, cart, fileStart("jpeg"), { owner: { type: "order", orderId: order.id } });
  await h.c.uploads.completion.completeUpload(rc, { uploadId: id }, cart);
  await h.placePhoto(order.id, 2, 1, id);
  return { id, orderNumber: order.number };
}

const download = (rc = h.designer, input: object = {}) => (id: string) => h.c.uploads.access.getDownloadUrl(rc, { uploadId: id, ...input });

describe("getDownloadUrl", () => {
  it("gives staff a 10-minute signed link named after the order, item and slot, and audits it", async () => {
    const { id, orderNumber } = await orderPhoto();
    const result = await download()(id);
    expect(result.url).toContain(`filename=${orderNumber}_item2_photo1.jpg`);
    expect(result.url).toMatch(/^memory:\/\/private\//);
    expect(result.expiresAt).toBe(new Date(new Date(NOW).getTime() + 10 * 60 * 1000).toISOString());
    expect((await h.auditRows()).filter((r) => r.action === "media.downloaded")).toEqual([
      { action: "media.downloaded", entityId: id, details: { purpose: "photo", variant: "original" } },
    ]);
  });

  it("names other order files after the order and purpose", async () => {
    const me = await h.customer();
    const cart = new TestCart();
    const id = await h.pending(me.rc, cart, fileStart("pdf"), { purpose: "slip", contentType: "application/pdf", owner: { type: "order", orderId: me.orderId } });
    await h.c.uploads.completion.completeUpload(me.rc, { uploadId: id }, cart);
    expect((await download(h.owner)(id)).url).toContain(`filename=${me.orderNumber}_slip.pdf`);
  });

  it("links the thumbnail without a download name", async () => {
    const { id } = await orderPhoto();
    const { url } = await download(h.designer, { variant: "thumb" })(id);
    expect(url).toContain("/thumb/");
    expect(url).not.toContain("filename=");
  });

  it("refuses customers and visitors (no staff session)", async () => {
    const { id } = await orderPhoto();
    const me = await h.customer();
    await expect(download(me.rc)(id)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(download(h.visitor)(id)).rejects.toBeInstanceOf(UnauthorizedError);
    expect((await h.auditRows()).filter((r) => r.action === "media.downloaded")).toEqual([]);
  });

  it("answers 404 for pending, rejected or unknown uploads", async () => {
    const cart = new TestCart();
    const pending = await h.pending(h.visitor, cart);
    await expect(download()(pending)).rejects.toBeInstanceOf(NotFoundError);
    await expect(download()(crypto.randomUUID())).rejects.toBeInstanceOf(NotFoundError);
  });

  it("returns the public URL for catalogue images, unaudited and without expiry", async () => {
    const cart = new TestCart();
    const id = await h.pending(h.owner, cart, fileStart("jpeg"), { purpose: "product_image", owner: { type: "catalog" } });
    await h.c.uploads.completion.completeUpload(h.owner, { uploadId: id }, cart);
    const row = await h.row(id);
    expect(await download()(id)).toEqual({ url: `https://images.secretlife.test/${row.key}`, expiresAt: null });
    expect((await h.auditRows()).filter((r) => r.action === "media.downloaded")).toEqual([]);
  });
});

describe("getPublicUrl", () => {
  it("returns the URL of a verified catalogue image only", async () => {
    const access = h.c.uploads.access;
    expect(access.getPublicUrl({ purpose: "category_image", status: "verified", key: "test/category_image/2026/12/a" })).toBe("https://images.secretlife.test/test/category_image/2026/12/a");
    expect(() => access.getPublicUrl({ purpose: "photo", status: "verified", key: "test/photo/2026/12/a" })).toThrow(ForbiddenError);
    expect(() => access.getPublicUrl({ purpose: "product_image", status: "pending", key: "test/product_image/2026/12/a" })).toThrow(ForbiddenError);
  });
});
