import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/server/lib/errors";
import { fileStart } from "@/tests/fixtures/images";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createUploadsHarness, HOUR_MS, TestCart, type UploadsHarness } from "./uploads-harness";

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

const purge = (limit = 100) => h.c.uploads.lifecycle.purgeDue(h.system, limit);

describe("purgeDue", () => {
  it("deletes pending uploads 24 hours after they were requested, object and row", async () => {
    const id = await h.pending(h.visitor, new TestCart());
    const { key } = await h.row(id);
    h.c.ports.clock.advance(23 * HOUR_MS);
    expect(await purge()).toEqual({ purged: 0 });
    h.c.ports.clock.advance(HOUR_MS);
    expect(await purge()).toEqual({ purged: 1 });
    expect(await h.row(id)).toMatchObject({ status: "deleted" });
    expect(h.object("private", key)).toBeUndefined();
    expect((await h.auditRows()).filter((r) => r.action === "media.purged")).toEqual([
      { action: "media.purged", entityId: id, details: { purpose: "photo", status: "pending" } },
    ]);
  });

  it("keeps verified uploads until they are scheduled, then deletes the file and thumbnail", async () => {
    const cart = new TestCart();
    const me = await h.customer();
    const id = await h.pending(me.rc, cart, fileStart("jpeg"), { owner: { type: "order", orderId: me.orderId } });
    await h.c.uploads.completion.completeUpload(me.rc, { uploadId: id }, cart);
    const row = await h.row(id);
    h.c.ports.clock.advance(48 * HOUR_MS);
    expect(await purge()).toEqual({ purged: 0 });

    const after = new Date(h.c.ports.clock.now().getTime() + 90 * 24 * HOUR_MS);
    const scheduled = await h.c.ports.tx.run((tx) => h.c.uploads.lifecycle.markForDeletion(tx, h.system, { ownerRef: me.orderId, after }));
    expect(scheduled).toBe(1);
    expect((await h.auditRows()).map((r) => r.action)).toContain("media.deletion_scheduled");
    expect(await purge()).toEqual({ purged: 0 });

    h.c.ports.clock.set(after);
    expect(await purge()).toEqual({ purged: 1 });
    expect(h.object("private", row.key)).toBeUndefined();
    expect(h.object("private", row.thumbKey ?? "")).toBeUndefined();
  });

  it("deletes catalogue images from the public bucket too", async () => {
    const cart = new TestCart();
    const id = await h.pending(h.owner, cart, fileStart("jpeg"), { purpose: "product_image", owner: { type: "catalog" } });
    await h.c.uploads.completion.completeUpload(h.owner, { uploadId: id }, cart);
    const row = await h.row(id);
    const ownerId = row.ownerRef;
    await h.c.ports.tx.run((tx) => h.c.uploads.lifecycle.markForDeletion(tx, h.system, { ownerRef: ownerId, after: h.c.ports.clock.now() }));
    expect(await purge()).toEqual({ purged: 1 });
    expect(h.object("public", row.key)).toBeUndefined();
    expect(h.object("public", row.thumbKey ?? "")).toBeUndefined();
  });

  it("works in batches, oldest first", async () => {
    const ids = [];
    for (let i = 0; i < 3; i++) {
      ids.push(await h.pending(h.visitor, new TestCart()));
      h.c.ports.clock.advance(60_000);
    }
    h.c.ports.clock.advance(25 * HOUR_MS);
    expect(await purge(2)).toEqual({ purged: 2 });
    expect((await h.row(ids[2] ?? "")).status).toBe("pending");
    expect(await purge(2)).toEqual({ purged: 1 });
    expect(await purge(2)).toEqual({ purged: 0 });
  });

  it("keeps an order's bank slip for a year when its photos are deleted", async () => {
    const cart = new TestCart();
    const me = await h.customer();
    const order = { owner: { type: "order", orderId: me.orderId } } as const;
    const photo = await h.pending(me.rc, cart, fileStart("jpeg"), order);
    const slip = await h.pending(me.rc, cart, fileStart("jpeg"), { ...order, purpose: "slip" });
    for (const uploadId of [photo, slip]) await h.c.uploads.completion.completeUpload(me.rc, { uploadId }, cart);
    const start = h.c.ports.clock.now().getTime();
    await h.c.ports.tx.run((tx) => h.c.uploads.lifecycle.markForDeletion(tx, h.system, { ownerRef: me.orderId, after: new Date(start + 15 * 24 * HOUR_MS) }));
    h.c.ports.clock.set(new Date(start + 364 * 24 * HOUR_MS));
    expect(await purge()).toEqual({ purged: 1 });
    expect((await h.row(photo)).status).toBe("deleted");
    expect((await h.row(slip)).status).toBe("verified");
    h.c.ports.clock.set(new Date(start + 365 * 24 * HOUR_MS));
    expect(await purge()).toEqual({ purged: 1 });
  });

  it("is for the retention job only", async () => {
    await expect(h.c.uploads.lifecycle.purgeDue(h.owner, 10)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(h.c.uploads.lifecycle.purgeDue(h.visitor, 10)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
