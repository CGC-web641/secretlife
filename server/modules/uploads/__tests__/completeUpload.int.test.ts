import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/lib/errors";
import { REJECT_MESSAGES } from "@/server/modules/uploads/domain/rejection";
import type { AdminUserId } from "@/server/domain/ids";
import { fileStart } from "@/tests/fixtures/images";
import { testRequestContext } from "@/tests/setup/test-container";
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

const complete = (uploadId: string, cart: TestCart, extra: object = {}) => h.c.uploads.completion.completeUpload(h.visitor, { uploadId, ...extra }, cart);

/** Completes and expects a rejection with the given reason; checks the row, the object and the audit. */
async function expectRejected(uploadId: string, cart: TestCart, reason: keyof typeof REJECT_MESSAGES): Promise<void> {
  const key = (await h.row(uploadId)).key;
  await expect(complete(uploadId, cart)).rejects.toThrow(new ValidationError(REJECT_MESSAGES[reason]));
  expect(await h.row(uploadId)).toMatchObject({ status: "rejected", rejectReason: reason });
  expect(h.object("private", key)).toBeUndefined();
  expect((await h.auditRows()).filter((r) => r.action === "media.rejected")).toEqual([
    { action: "media.rejected", entityId: uploadId, details: { purpose: expect.any(String), reason } },
  ]);
}

describe("completeUpload: verified files", () => {
  it("re-encodes a photo to JPEG (q92, at most 8000 px), writes a 400 px WebP thumbnail and marks it verified", async () => {
    const cart = new TestCart();
    const id = await h.pending(h.visitor, cart);
    const dto = await complete(id, cart);

    expect(dto).toEqual({ uploadId: id, mime: "image/jpeg", width: 2400, height: 3000, quality: null });
    expect(h.c.ports.image.calls).toEqual([
      { format: "jpeg", quality: 92, maxDimension: 8000 },
      { format: "webp", quality: 80, maxDimension: 400 },
    ]);
    const row = await h.row(id);
    expect(row).toMatchObject({ status: "verified", mime: "image/jpeg", width: 2400, height: 3000, deleteAfter: new Date(h.c.ports.clock.now().getTime() + (7 * 24 + 1) * HOUR_MS), thumbKey: `${row.key.replace(/[^/]+$/, "")}thumb/${id}.webp` });
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(h.object("private", row.key)).toBeDefined();
    expect(h.object("private", row.thumbKey ?? "")).toBeDefined();
    expect((await h.auditRows()).map((r) => r.action)).toEqual(["media.verified"]);
  });

  it("is idempotent: a second call returns the same result without re-encoding", async () => {
    const cart = new TestCart();
    const id = await h.pending(h.visitor, cart);
    const first = await complete(id, cart);
    expect(await complete(id, cart)).toEqual(first);
    expect(h.c.ports.image.calls).toHaveLength(2);
    expect((await h.auditRows()).filter((r) => r.action === "media.verified")).toHaveLength(1);
  });

  it("reports low resolution against the print size (150 dpi on the long side)", async () => {
    const cart = new TestCart();
    h.c.ports.image.dimensions = { width: 1200, height: 1600 };
    const id = await h.pending(h.visitor, cart);
    expect((await complete(id, cart, { printSize: { widthIn: 12, heightIn: 16 } })).quality).toEqual({ lowResolution: true });
    expect((await complete(id, cart, { printSize: { widthIn: 8, heightIn: 10 } })).quality).toEqual({ lowResolution: false });
  });

  it("moves catalogue images to the public bucket as WebP (at most 2000 px)", async () => {
    const cart = new TestCart();
    const id = await h.pending(h.owner, cart, fileStart("png"), { purpose: "product_image", contentType: "image/png", owner: { type: "catalog" } });
    const dto = await h.c.uploads.completion.completeUpload(h.owner, { uploadId: id }, cart);
    expect(dto.mime).toBe("image/webp");
    expect(h.c.ports.image.calls[0]).toEqual({ format: "webp", quality: 85, maxDimension: 2000 });
    const row = await h.row(id);
    expect(h.object("public", row.key)).toBeDefined();
    expect(h.object("public", row.thumbKey ?? "")).toBeDefined();
    expect(h.object("private", row.key)).toBeUndefined();
  });

  it("keeps a PDF slip as it is, without a thumbnail", async () => {
    const me = await h.customer();
    const cart = new TestCart();
    const pdf = fileStart("pdf");
    const id = await h.pending(me.rc, cart, pdf, { purpose: "slip", contentType: "application/pdf", owner: { type: "order", orderId: me.orderId } });
    expect(await h.c.uploads.completion.completeUpload(me.rc, { uploadId: id }, cart)).toEqual({ uploadId: id, mime: "application/pdf", width: null, height: null, quality: null });
    expect(await h.row(id)).toMatchObject({ status: "verified", thumbKey: null, bytes: pdf.byteLength });
    expect(h.c.ports.image.calls).toEqual([]);
  });
});

describe("completeUpload: rejected files", () => {
  it("rejects when nothing was uploaded", async () => {
    const cart = new TestCart();
    const id = await h.request(h.visitor, cart);
    await expectRejected(id, cart, "missing");
  });

  it("rejects when the stored size differs from the declared size", async () => {
    const cart = new TestCart();
    const id = await h.request(h.visitor, cart, { contentLength: 5000 });
    await h.put(id, fileStart("jpeg", 4096));
    await expectRejected(id, cart, "size_mismatch");
  });

  it("rejects a file that isn't an image (text renamed to .jpg)", async () => {
    const cart = new TestCart();
    await expectRejected(await h.pending(h.visitor, cart, fileStart("text")), cart, "unrecognised");
  });

  it("rejects a PNG declared as JPEG", async () => {
    const cart = new TestCart();
    await expectRejected(await h.pending(h.visitor, cart, fileStart("png")), cart, "type_mismatch");
  });

  it("rejects HEIC where the server can't decode it", async () => {
    const cart = new TestCart();
    h.c.ports.image.undecodable.add("heic");
    await expectRejected(await h.pending(h.visitor, cart, fileStart("heic"), { contentType: "image/heic" }), cart, "undecodable");
  });

  it("rejects images under 200 px or over 12000 px on a side", async () => {
    const cart = new TestCart();
    h.c.ports.image.dimensions = { width: 199, height: 3000 };
    await expectRejected(await h.pending(h.visitor, cart), cart, "too_small");
    await testDb.reset();
    h = await createUploadsHarness(testDb.db);
    h.c.ports.image.dimensions = { width: 12_001, height: 3000 };
    const other = new TestCart();
    await expectRejected(await h.pending(h.visitor, other), other, "too_large");
  });

  it("rejects an image the codec fails on", async () => {
    const cart = new TestCart();
    h.c.ports.image.reencode = async () => {
      throw new Error("corrupt");
    };
    await expectRejected(await h.pending(h.visitor, cart), cart, "unreadable");
  });

  it("keeps answering with the rejection on a retry", async () => {
    const cart = new TestCart();
    const id = await h.pending(h.visitor, cart, fileStart("text"));
    await expect(complete(id, cart)).rejects.toBeInstanceOf(ValidationError);
    await expect(complete(id, cart)).rejects.toThrow(REJECT_MESSAGES.unrecognised);
  });
});

describe("completeUpload: who may complete", () => {
  it("answers 403 to another cart and 404 for an unknown upload", async () => {
    const id = await h.pending(h.visitor, new TestCart());
    await expect(complete(id, new TestCart())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(complete(crypto.randomUUID(), new TestCart())).rejects.toBeInstanceOf(NotFoundError);
  });

  it("answers 403 to another customer for an order upload", async () => {
    const me = await h.customer();
    const other = await h.customer();
    const id = await h.pending(me.rc, new TestCart(), fileStart("pdf"), { purpose: "slip", contentType: "application/pdf", owner: { type: "order", orderId: me.orderId } });
    await expect(h.c.uploads.completion.completeUpload(other.rc, { uploadId: id }, new TestCart())).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets only the staff member who started a catalogue upload finish it", async () => {
    const id = await h.pending(h.owner, new TestCart(), fileStart("jpeg"), { purpose: "category_image", owner: { type: "catalog" } });
    const secondOwner = await h.f.makeAdmin({ role: "owner" });
    const rc = testRequestContext({ type: "admin", id: secondOwner.id as AdminUserId, role: "owner" });
    await expect(h.c.uploads.completion.completeUpload(rc, { uploadId: id }, new TestCart())).rejects.toBeInstanceOf(ForbiddenError);
  });
});
