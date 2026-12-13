import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "@/server/lib/errors";
import { fileStart } from "@/tests/fixtures/images";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createUploadsHarness, TestCart, type UploadsHarness } from "./uploads-harness";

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

/** A verified photo in the given cart. */
async function verifiedPhoto(cart: TestCart): Promise<string> {
  const id = await h.pending(h.visitor, cart);
  await h.c.uploads.completion.completeUpload(h.visitor, { uploadId: id }, cart);
  return id;
}

const attach = (uploadIds: readonly string[], orderId: string, cartId: string) =>
  h.c.ports.tx.run((tx) => h.c.uploads.lifecycle.attachToOrder(tx, h.visitor, { uploadIds, orderId, cartId }));

describe("attachToOrder", () => {
  it("moves the cart's verified photos to the order and audits it", async () => {
    const cart = new TestCart();
    const ids = [await verifiedPhoto(cart), await verifiedPhoto(cart)];
    const { orderId } = await h.customer();
    await attach(ids, orderId, cart.ensure());
    for (const id of ids) expect(await h.row(id)).toMatchObject({ ownerType: "order", ownerRef: orderId });
    expect((await h.auditRows()).filter((r) => r.action === "media.attached")).toEqual([
      { action: "media.attached", entityId: orderId, details: { uploads: 2 } },
    ]);
  });

  it("treats a repeated id as one photo", async () => {
    const cart = new TestCart();
    const id = await verifiedPhoto(cart);
    const { orderId } = await h.customer();
    await attach([id, id], orderId, cart.ensure());
    expect(await h.row(id)).toMatchObject({ ownerType: "order", ownerRef: orderId });
  });

  it("refuses a pending, rejected or unknown upload, and changes nothing", async () => {
    const cart = new TestCart();
    const good = await verifiedPhoto(cart);
    const pending = await h.pending(h.visitor, cart);
    const rejected = await h.pending(h.visitor, cart, fileStart("text"));
    await h.c.uploads.completion.completeUpload(h.visitor, { uploadId: rejected }, cart).catch(() => undefined);
    const { orderId } = await h.customer();
    for (const bad of [pending, rejected, crypto.randomUUID()]) {
      await expect(attach([good, bad], orderId, cart.ensure())).rejects.toBeInstanceOf(ValidationError);
    }
    expect(await h.row(good)).toMatchObject({ ownerType: "cart", ownerRef: cart.id });
  });

  it("refuses photos from another cart", async () => {
    const mine = new TestCart();
    const theirs = new TestCart();
    const id = await verifiedPhoto(theirs);
    const { orderId } = await h.customer();
    await expect(attach([id], orderId, mine.ensure())).rejects.toThrow("no longer available");
    expect(await h.row(id)).toMatchObject({ ownerType: "cart", ownerRef: theirs.id });
  });

  it("refuses a photo already attached to an order", async () => {
    const cart = new TestCart();
    const id = await verifiedPhoto(cart);
    const first = await h.customer();
    const second = await h.customer();
    await attach([id], first.orderId, cart.ensure());
    await expect(attach([id], second.orderId, cart.ensure())).rejects.toBeInstanceOf(ValidationError);
  });
});
