import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createUploadsHarness, HOUR_MS, TestCart, type UploadsHarness } from "./uploads-harness";

// ADR 0027: photos that aren't on an order are deleted when they leave the cart, or with it after 7 days.
let testDb: TestDb;
let h: UploadsHarness;
const DAY = 24 * HOUR_MS;

beforeAll(async () => { testDb = await createTestDb(); });
afterAll(async () => { await testDb.close(); });
beforeEach(async () => {
  await testDb.reset();
  h = await createUploadsHarness(testDb.db);
});

async function photo(cart: TestCart): Promise<string> {
  const id = await h.pending(h.visitor, cart);
  await h.c.uploads.completion.completeUpload(h.visitor, { uploadId: id }, cart);
  return id;
}
const update = (cart: TestCart, keep: string[], discard: string[]) => h.c.uploads.cartPhotos.update(h.visitor, { keep, discard }, cart);
const purge = () => h.c.uploads.lifecycle.purgeDue(h.system, 100);
const attach = (id: string, orderId: string, cart: TestCart) =>
  h.c.ports.tx.run((tx) => h.c.uploads.lifecycle.attachToOrder(tx, h.visitor, { uploadIds: [id], orderId, cartId: cart.ensure() }));

describe("photos that are never ordered", () => {
  it("deletes a photo taken out of the cart, file and thumbnail, and keeps the others", async () => {
    const cart = new TestCart();
    const [gone, kept] = [await photo(cart), await photo(cart)];
    const row = await h.row(gone);
    expect(await update(cart, [kept], [gone])).toEqual({ kept: 1, discarded: 1 });
    expect((await h.auditRows()).filter((r) => r.action === "media.cart_discarded")).toEqual([{ action: "media.cart_discarded", entityId: cart.id, details: { uploads: 1 } }]);
    h.c.ports.clock.advance(DAY);
    expect(await purge()).toEqual({ purged: 1 });
    expect(h.object("private", row.key)).toBeUndefined();
    expect(h.object("private", row.thumbKey ?? "")).toBeUndefined();
    expect((await h.row(kept)).status).toBe("verified");
  });

  it("deletes untouched photos 7 days after the cart's last change", async () => {
    const cart = new TestCart();
    const id = await photo(cart);
    h.c.ports.clock.advance(5 * DAY);
    await update(cart, [id], []);
    h.c.ports.clock.advance(7 * DAY);
    expect(await purge()).toEqual({ purged: 0 });
    h.c.ports.clock.advance(HOUR_MS);
    expect(await purge()).toEqual({ purged: 1 });
  });

  it("keeps a photo that was put back within the hour", async () => {
    const cart = new TestCart();
    const id = await photo(cart);
    await update(cart, [], [id]);
    await update(cart, [id], []);
    h.c.ports.clock.advance(DAY);
    expect(await purge()).toEqual({ purged: 0 });
  });

  it("never changes another cart's photos, or anything without a cart", async () => {
    const id = await photo(new TestCart());
    const before = (await h.row(id)).deleteAfter;
    expect(await update(new TestCart("b".repeat(22)), [], [id])).toEqual({ kept: 0, discarded: 0 });
    expect(await update(new TestCart(), [], [id])).toEqual({ kept: 0, discarded: 0 });
    expect((await h.row(id)).deleteAfter).toEqual(before);
  });

  it("refuses anything but two lists of upload ids", async () => {
    await expect(h.c.uploads.cartPhotos.update(h.visitor, { keep: ["x"], discard: [] }, new TestCart())).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("photos that are ordered", () => {
  it("are no longer deleted with the cart, even when the browser clears it afterwards", async () => {
    const cart = new TestCart();
    const id = await photo(cart);
    const { orderId } = await h.customer();
    await update(cart, [], [id]); // another tab removed it a moment before
    await attach(id, orderId, cart);
    expect(await update(cart, [], [id])).toEqual({ kept: 0, discarded: 0 });
    h.c.ports.clock.advance(30 * DAY);
    expect(await purge()).toEqual({ purged: 0 });
    expect(await h.row(id)).toMatchObject({ status: "verified", ownerType: "order", deleteAfter: null });
  });

  it("can't include a photo that is already due for deletion", async () => {
    const cart = new TestCart();
    const id = await photo(cart);
    const { orderId } = await h.customer();
    h.c.ports.clock.advance(8 * DAY);
    await expect(attach(id, orderId, cart)).rejects.toThrow("upload them again");
  });
});
