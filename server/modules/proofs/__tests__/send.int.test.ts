import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "@/server/lib/crypto";
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createProofsHarness, PROOF_BYTES, type ProofsHarness } from "./proofs-harness";

let testDb: TestDb;
let h: ProofsHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createProofsHarness(testDb.db);
});

describe("send", () => {
  it("sends version 1 from design: proof row, stage proof_sent, event, audit and a proof.sent message", async () => {
    const order = await h.order();
    const sent = await h.send(order);
    expect(sent).toMatchObject({ orderId: order.id, number: order.number, version: 1, stage: "proof_sent" });
    expect((await h.orderRow(order.id)).stage).toBe("proof_sent");
    const [proof] = await h.proofRows(order.id);
    expect(proof).toMatchObject({ id: sent.proofId, version: 1, decision: "pending", sentVia: "whatsapp", expiresAt: new Date("2027-01-09T04:30:00.000Z") });
    expect((await h.events(order.id)).at(-1)).toMatchObject({ type: "proof.sent", data: { proofId: sent.proofId, version: 1, channel: "whatsapp" } });
    expect(await h.audit("proof.sent")).toHaveLength(1);
    const [message] = await h.outbox("proof.sent");
    expect(message?.payload).toMatchObject({ proofId: sent.proofId, orderId: order.id, number: order.number, version: 1, channel: "whatsapp" });
  });

  it("stores only the token's hash; the outbox carries the link token encrypted", async () => {
    const order = await h.order();
    const sent = await h.send(order);
    const token = await h.tokenOf(sent.proofId);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [proof] = await h.proofRows(order.id);
    expect(proof?.tokenHash).toBe(await sha256Hex(token));
    expect(JSON.stringify(await h.outbox("proof.sent"))).not.toContain(token);
    expect(JSON.stringify(await h.audit("proof.sent"))).not.toContain(token);
  });

  it("builds a wa.me link with the message and proof link encoded (spaces, emoji, newlines)", async () => {
    const order = await h.order();
    const sent = await h.send(order);
    const token = await h.tokenOf(sent.proofId);
    const url = new URL(sent.whatsappUrl ?? "");
    expect(`${url.origin}${url.pathname}`).toBe("https://wa.me/94771234567");
    expect(sent.whatsappUrl).toContain("%F0%9F%92%95");
    expect(sent.whatsappUrl).toContain("%0A");
    expect(sent.whatsappUrl).not.toMatch(/ /);
    expect(url.searchParams.get("text")).toBe(`Hi Nethmi! Here's your proof 💕\nReply with any changes.\n\nhttps://secretlife.test/proof/${token}`);
  });

  it("returns no WhatsApp link for the email channel", async () => {
    const order = await h.order();
    expect((await h.send(order, { channel: "email" })).whatsappUrl).toBeNull();
  });

  it("makes a watermarked preview that differs from the original", async () => {
    const order = await h.order();
    const sent = await h.send(order);
    const [proof] = await h.proofRows(order.id);
    const preview = await h.upload(proof?.previewUploadId ?? "");
    expect(preview).toMatchObject({ purpose: "proof", status: "verified", mime: "image/webp", ownerType: "order", ownerRef: order.id });
    expect(preview.key).not.toBe((await h.upload(proof?.uploadId ?? "")).key);
    const bytes = await h.c.ports.storage.get({ bucket: "private", key: preview.key });
    expect(bytes && Buffer.from(bytes).equals(Buffer.from(PROOF_BYTES))).toBe(false);
    expect(h.c.ports.image.watermarks).toEqual([{ text: "SECRET LIFE · PROOF", maxDimension: 1600 }]);
    expect(sent.version).toBe(1);
  });

  it("sends a PDF proof without a preview", async () => {
    const order = await h.order();
    await h.send(order, { uploadId: await h.proofFile(order, { mime: "application/pdf" }) });
    expect((await h.proofRows(order.id))[0]?.previewUploadId).toBeNull();
    expect(h.c.ports.image.watermarks).toEqual([]);
  });

  it("numbers versions: after changes, version 2, and version 1 can no longer be decided", async () => {
    const order = await h.order();
    const first = await h.send(order);
    const firstToken = await h.tokenOf(first.proofId);
    await h.c.proofs.decisions.decideByToken(h.customer, { token: firstToken, decision: "changes_requested", note: "Please make the names larger." });
    const second = await h.send(order);
    expect(second.version).toBe(2);
    const old = await h.c.proofs.decisions.viewByToken(h.customer, firstToken);
    expect(old).toMatchObject({ version: 1, isLatest: false, canDecide: false, decision: "changes_requested" });
  });

  it("only sends from design", async () => {
    for (const stage of ["new", "proof_sent", "production", "cancelled"] as const) {
      const order = await h.order({ stage });
      await expect(h.send(order)).rejects.toThrow(ConflictError);
    }
    expect(await h.outbox("proof.sent")).toEqual([]);
  });

  it("needs a verified proof upload of this order", async () => {
    const order = await h.order();
    const otherOrder = await h.order();
    await expect(h.send(order, { uploadId: await h.proofFile(order, { status: "pending" }) })).rejects.toThrow(ValidationError);
    await expect(h.send(order, { uploadId: await h.proofFile(otherOrder) })).rejects.toThrow(ValidationError);
    const photo = await h.f.makeUpload({ purpose: "photo", ownerType: "order", ownerRef: order.id });
    await expect(h.send(order, { uploadId: photo.id })).rejects.toThrow(ValidationError);
    expect((await h.orderRow(order.id)).stage).toBe("designing");
  });

  it("validates the message and answers 404 for an unknown order", async () => {
    const order = await h.order();
    await expect(h.send(order, { message: "Hi" })).rejects.toThrow(ValidationError);
    await expect(h.c.proofs.sending.send(h.designer, { orderId: "00000000-0000-4000-8000-000000000000", uploadId: "00000000-0000-4000-8000-000000000001", channel: "email", message: "Here is your proof." })).rejects.toThrow(NotFoundError);
  });

  it("is for staff: the owner may send, anonymous and customers get 401", async () => {
    const order = await h.order();
    const uploadId = await h.proofFile(order);
    const input = { orderId: order.id, uploadId, channel: "email" as const, message: "Here is your proof." };
    await expect(h.c.proofs.sending.send(h.anonymous, input)).rejects.toThrow(UnauthorizedError);
    await expect(h.c.proofs.sending.send(h.customer, input)).rejects.toThrow(UnauthorizedError);
    await expect(h.c.proofs.sending.send(h.owner, input)).resolves.toMatchObject({ version: 1 });
  });
});

describe("listForOrder", () => {
  it("lists every version with decisions, notes, replaced flags and preview links", async () => {
    const order = await h.order();
    const first = await h.send(order);
    await h.c.proofs.decisions.decideByToken(h.customer, { token: await h.tokenOf(first.proofId), decision: "changes_requested", note: "Please make the names larger." });
    await h.send(order);
    const list = await h.c.proofs.sending.listForOrder(h.designer, { orderId: order.id });
    expect(list.map((p) => [p.version, p.decision, p.decidedBy, p.note, p.replaced])).toEqual([
      [1, "changes_requested", "customer", "Please make the names larger.", false],
      [2, "pending", null, null, false],
    ]);
    expect(list[0]?.previewUrl).toMatch(/^memory:\/\//);
    await expect(h.c.proofs.sending.listForOrder(h.customer, { orderId: order.id })).rejects.toThrow(UnauthorizedError);
  });
});
