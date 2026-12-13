import { eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { auditLog, orderEvents, orders, outbox, proofs, uploads } from "@/server/db/schema";
import type { AdminUserId, CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { outboxTokenContext } from "@/server/lib/outbox/outbox";
import type { ProofSentDto, SendProofInput } from "@/shared/schemas/proofs";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

type OrderRow = typeof orders.$inferSelect;

/** A tiny "image": real JPEG magic bytes, then filler. The fake processor never decodes it. */
export const PROOF_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 60 }, (_, i) => i)]);

export async function createProofsHarness(db: Db) {
  const c: TestContainer = createTestContainer(db, { now: "2026-12-10T04:30:00.000Z" });
  const f: Factories = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const customerRow = await f.makeCustomer({ fullName: "Nethmi Perera" });
  const otherRow = await f.makeCustomer({ fullName: "Kasun Silva" });
  const designerRow = await f.makeAdmin({ role: "designer" });
  const ownerRow = await f.makeAdmin({ role: "owner" });
  const customer = testRequestContext({ type: "customer", id: customerRow.id as CustomerId, verified: true });

  async function proofFile(order: OrderRow, options: { readonly mime?: string; readonly status?: "verified" | "pending" } = {}): Promise<string> {
    const upload = await f.makeUpload({ purpose: "proof", ownerType: "order", ownerRef: order.id, mime: options.mime ?? "image/jpeg", status: options.status ?? "verified" });
    await c.ports.storage.put({ bucket: "private", key: upload.key }, PROOF_BYTES, { contentType: options.mime ?? "image/jpeg" });
    return upload.id;
  }

  async function send(order: OrderRow, input: Partial<SendProofInput> = {}): Promise<ProofSentDto> {
    const uploadId = input.uploadId ?? (await proofFile(order));
    return c.proofs.sending.send(designer, { orderId: order.id, uploadId, channel: "whatsapp", message: "Hi Nethmi! Here's your proof 💕\nReply with any changes.", ...input });
  }
  const designer = testRequestContext({ type: "admin", id: designerRow.id as AdminUserId, role: "designer" });

  /** The raw token, read back from the encrypted outbox payload (as the notifications module will). */
  async function tokenOf(proofId: string): Promise<string> {
    const [row] = await db.select().from(outbox).where(eq(outbox.dedupeKey, `proof.sent:${proofId}`));
    const enc = row?.payload["tokenEnc"];
    if (typeof enc !== "string") throw new Error("no proof.sent message");
    return c.ports.secretBox.decrypt(enc, outboxTokenContext("proof.sent", proofId));
  }

  return {
    c, f, db, customerRow, proofFile, send, tokenOf, designer, customer,
    owner: testRequestContext({ type: "admin", id: ownerRow.id as AdminUserId, role: "owner" }) as RequestContext,
    other: testRequestContext({ type: "customer", id: otherRow.id as CustomerId, verified: true }) as RequestContext,
    anonymous: testRequestContext() as RequestContext,
    order: (overrides: Parameters<Factories["makeOrder"]>[0] = {}) => f.makeOrder({ customer: customerRow, stage: "designing", paymentStatus: "paid", phone: "+94771234567", ...overrides }),
    async orderRow(id: string) {
      const [row] = await db.select().from(orders).where(eq(orders.id, id));
      if (!row) throw new Error("no order");
      return row;
    },
    proofRows: (orderId: string) => db.select().from(proofs).where(eq(proofs.orderId, orderId)).orderBy(proofs.version),
    events: (orderId: string) => db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(orderEvents.createdAt),
    outbox: (type: string) => db.select().from(outbox).where(eq(outbox.type, type)),
    audit: (action: string) => db.select().from(auditLog).where(eq(auditLog.action, action)),
    async upload(id: string) {
      const [row] = await db.select().from(uploads).where(eq(uploads.id, id));
      if (!row) throw new Error("no upload");
      return row;
    },
  };
}

export type ProofsHarness = Awaited<ReturnType<typeof createProofsHarness>>;
