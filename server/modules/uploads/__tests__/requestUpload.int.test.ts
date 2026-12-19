import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError, RateLimitedError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createUploadsHarness, HOUR_MS, NOW, TestCart, type UploadsHarness } from "./uploads-harness";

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

const request = (cart = new TestCart(), input = {}) =>
  h.c.uploads.requests.requestUpload(h.visitor, { purpose: "photo", contentType: "image/jpeg", contentLength: 4096, originalName: "IMG_0001.jpg", owner: { type: "cart" }, ...input }, cart);

describe("requestUpload", () => {
  it("returns a signed PUT URL and stores a pending row that expires in 24 hours", async () => {
    const cart = new TestCart();
    const signed = await request(cart);
    expect(signed).toMatchObject({ method: "PUT", headers: { "content-type": "image/jpeg" } });
    expect(signed.url).toMatch(/^memory:\/\/private\/test\/photo\/2026\/12\/[0-9a-f-]{36}\?/);
    expect(new Date(signed.expiresAt).getTime()).toBe(new Date(NOW).getTime() + 300_000);

    const row = await h.row(signed.uploadId);
    expect(row).toMatchObject({
      status: "pending", purpose: "photo", ownerType: "cart", ownerRef: cart.id, declaredType: "image/jpeg", declaredBytes: 4096,
      originalName: "IMG_0001.jpg", key: `test/photo/2026/12/${signed.uploadId}`,
    });
    expect(row.deleteAfter?.getTime()).toBe(new Date(NOW).getTime() + 24 * HOUR_MS);
  });

  it("creates the cart session when the visitor has none", async () => {
    const cart = new TestCart();
    expect(cart.id).toBeNull();
    await request(cart);
    expect(cart.id).not.toBeNull();
  });

  it("never puts the original file name in the storage key", async () => {
    const { uploadId } = await request(new TestCart(), { originalName: "../../etc/passwd.jpg" });
    expect((await h.row(uploadId)).key).not.toContain("passwd");
  });

  it("rejects a type the purpose doesn't accept, including SVG", async () => {
    await expect(request(new TestCart(), { contentType: "image/svg+xml" })).rejects.toBeInstanceOf(ValidationError);
    await expect(request(new TestCart(), { contentType: "application/pdf" })).rejects.toThrow("isn't accepted");
  });

  it("rejects a file over the purpose's size limit", async () => {
    await expect(request(new TestCart(), { contentLength: 20 * 1024 * 1024 + 1 })).rejects.toThrow("larger than 20 MB");
  });

  it("rejects unknown fields (strict schema)", async () => {
    await expect(request(new TestCart(), { key: "attacker/chosen" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("uses the owner's limits setting, and the defaults when it is invalid", async () => {
    await h.setLimits({ photo: { maxBytes: 2 * 1024 * 1024 } });
    await expect(request(new TestCart(), { contentLength: 3 * 1024 * 1024 })).rejects.toThrow("larger than 2 MB");
    await testDb.reset();
    h = await createUploadsHarness(testDb.db);
    await h.setLimits({ photo: { maxBytes: "lots" } });
    await expect(request()).resolves.toMatchObject({ method: "PUT" });
    expect(h.c.ports.log.entries.some((e) => e.event === "uploads.limits_setting_invalid")).toBe(true);
  });

  it("lets one staff account fill a catalogue: the image limit is per library, not 12 per person", async () => {
    // Regression: the 13th product image of an admin account was refused, whatever product it was for.
    const image = { purpose: "product_image", contentType: "image/webp", contentLength: 4096, originalName: "frame.webp", owner: { type: "catalog" } };
    const upload = () => h.c.uploads.requests.requestUpload(h.owner, image, new TestCart());
    for (let n = 0; n < 13; n++) await upload();
    await h.setLimits({ product_image: { perOwner: 13 } });
    await expect(upload()).rejects.toThrow("The image library is full (13 images).");
  });

  it("answers 409 when the owner's quota is used up (pending and verified both count)", async () => {
    await h.setLimits({ photo: { perOwner: 2 } });
    const cart = new TestCart();
    await request(cart);
    await request(cart);
    await expect(request(cart)).rejects.toBeInstanceOf(ConflictError);
    await expect(request(new TestCart())).resolves.toMatchObject({ method: "PUT" });
  });
});

describe("rate limits", () => {
  it("allows 30 photo requests an hour per cart", async () => {
    const cart = new TestCart();
    for (let i = 0; i < 30; i++) await request(cart);
    await expect(request(cart)).rejects.toBeInstanceOf(RateLimitedError);
    h.c.ports.clock.advance(HOUR_MS);
    await expect(request(cart)).resolves.toMatchObject({ method: "PUT" });
  });

  it("allows 60 requests an hour per IP, across carts", async () => {
    for (let i = 0; i < 60; i++) await request(new TestCart());
    await expect(request(new TestCart())).rejects.toBeInstanceOf(RateLimitedError);
  });
});

describe("who may upload", () => {
  it("lets a customer add a photo or a slip to their own order", async () => {
    const me = await h.customer();
    const owner = { type: "order", orderId: me.orderId } as const;
    const photo = await h.c.uploads.requests.requestUpload(me.rc, { purpose: "photo", contentType: "image/jpeg", contentLength: 4096, originalName: "a.jpg", owner }, new TestCart());
    const slip = await h.c.uploads.requests.requestUpload(me.rc, { purpose: "slip", contentType: "application/pdf", contentLength: 4096, originalName: "slip.pdf", owner }, new TestCart());
    expect((await h.row(photo.uploadId)).ownerRef).toBe(me.orderId);
    expect((await h.row(slip.uploadId)).purpose).toBe("slip");
  });

  it("answers 404 for another customer's order, and 401 when signed out", async () => {
    const me = await h.customer();
    const other = await h.customer();
    const input = { purpose: "slip", contentType: "application/pdf", contentLength: 4096, originalName: "slip.pdf", owner: { type: "order", orderId: other.orderId } };
    await expect(h.c.uploads.requests.requestUpload(me.rc, input, new TestCart())).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.c.uploads.requests.requestUpload(h.visitor, input, new TestCart())).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("refuses an owner kind the purpose doesn't allow", async () => {
    await expect(request(new TestCart(), { owner: { type: "catalog" } })).rejects.toBeInstanceOf(ValidationError);
    await expect(request(new TestCart(), { purpose: "slip", contentType: "application/pdf" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("lets only owners add catalogue images, and only designers or owners add proofs", async () => {
    const image = { purpose: "product_image", contentType: "image/webp", contentLength: 4096, originalName: "frame.webp", owner: { type: "catalog" } };
    await expect(h.c.uploads.requests.requestUpload(h.designer, image, new TestCart())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(h.c.uploads.requests.requestUpload(h.visitor, image, new TestCart())).rejects.toBeInstanceOf(UnauthorizedError);
    const signed = await h.c.uploads.requests.requestUpload(h.owner, image, new TestCart());
    expect(await h.row(signed.uploadId)).toMatchObject({ ownerType: "admin", ownerRef: h.owner.actor.type === "admin" ? h.owner.actor.id : "" });

    const { orderId } = await h.customer();
    const proof = { purpose: "proof", contentType: "application/pdf", contentLength: 4096, originalName: "proof.pdf", owner: { type: "order", orderId } };
    await expect(h.c.uploads.requests.requestUpload(h.designer, proof, new TestCart())).resolves.toMatchObject({ method: "PUT" });
  });
});
