import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { Token } from "@/server/domain/token";
import { ConflictError, NotFoundError } from "@/server/lib/errors";
import { outboxTokenContext } from "@/server/lib/outbox/outbox";
import type { SecretBox } from "@/server/lib/secret-box";
import { parseInput } from "@/server/lib/validation";
import { ProofListInput, SendProofInput, type ProofSentDto, type StaffProofDto } from "@/shared/schemas/proofs";
import { WHATSAPP_TEMPLATES, whatsappLink } from "@/shared/whatsapp";
import type { ProofFiles, ProofOrders, ProofRecord, ProofRepository, ProofStaffGuard } from "./ports";

/** A proof link works for 30 days, or until the proof is decided. */
export const PROOF_LINK_TTL_MS = 30 * 24 * 60 * 60_000;

export interface ProofSendingDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly secretBox: SecretBox;
  readonly appUrl: string;
  readonly guard: ProofStaffGuard;
  readonly proofs: ProofRepository;
  readonly orders: ProofOrders;
  readonly files: ProofFiles;
}

/** The link the customer opens: `APP_URL/proof/<token>`. */
export const proofLink = (appUrl: string, token: Token): string => `${appUrl}/proof/${token.value}`;

/** Staff send proofs and see every version (prompt 10). */
export class ProofSendingService {
  constructor(private readonly d: ProofSendingDeps) {}

  /**
   * Designer or owner: sends a new proof version for an order in design. Makes the watermarked
   * preview, stores the proof with a fresh link token (hash only), moves the order to proof_sent
   * and queues `proof.sent` with the link encrypted. Older versions' links become read-only.
   * @returns the WhatsApp link to send from the business phone when the channel is WhatsApp.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (not a verified proof of this order),
   *   NotFoundError, ConflictError (not in design, or someone else sent one first).
   */
  async send(rc: RequestContext, raw: unknown): Promise<ProofSentDto> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(SendProofInput, raw);
    const order = await this.d.orders.find(this.d.db, input.orderId);
    if (!order) throw new NotFoundError("We couldn't find that order.");
    if (order.stage !== "designing") throw new ConflictError("Proofs can be sent only while the order is in design.");
    const { previewUploadId } = await this.d.files.createPreview(rc, { uploadId: input.uploadId, orderId: order.id });

    const token = Token.generate(this.d.random);
    const now = this.d.clock.now();
    const proofId = this.d.random.uuid();
    const tokenEnc = await this.d.secretBox.encrypt(token.value, outboxTokenContext("proof.sent", proofId));
    const version = await this.d.tx.run(async (tx) => {
      const next = ((await this.d.proofs.latestForOrder(tx, order.id))?.version ?? 0) + 1;
      await this.d.proofs.insert(tx, this.record({ proofId, orderId: order.id, version: next, uploadId: input.uploadId, previewUploadId, tokenHash: await token.hash(), channel: input.channel, message: input.message, now }));
      await this.d.orders.move(tx, rc, {
        order, from: "designing", to: "proof_sent", event: "proof.sent", data: { proofId, version: next, channel: input.channel }, audit: { proofId, version: next, channel: input.channel },
        messages: [{ type: "proof.sent", payload: { proofId, orderId: order.id, number: order.number, version: next, channel: input.channel, tokenEnc }, dedupeKey: `proof.sent:${proofId}` }],
      });
      return next;
    });
    const whatsappUrl = input.channel === "whatsapp" ? whatsappLink(order.phone, WHATSAPP_TEMPLATES.proofSent({ message: input.message, link: proofLink(this.d.appUrl, token) })) : null;
    return { proofId, orderId: order.id, number: order.number, version, stage: "proof_sent", whatsappUrl };
  }

  /**
   * Designer or owner: every proof version of an order, oldest first, with decisions and notes.
   * @throws UnauthorizedError, ForbiddenError, ValidationError, NotFoundError.
   */
  async listForOrder(rc: RequestContext, raw: unknown): Promise<StaffProofDto[]> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const { orderId } = parseInput(ProofListInput, raw);
    if (!(await this.d.orders.find(this.d.db, orderId))) throw new NotFoundError("We couldn't find that order.");
    const all = await this.d.proofs.listForOrder(this.d.db, orderId);
    const latest = all.at(-1)?.id;
    return Promise.all(all.map(async (proof) => ({
      id: proof.id, version: proof.version, sentAt: proof.sentAt.toISOString(), sentVia: proof.sentVia, message: proof.message, decision: proof.decision,
      replaced: proof.decision === "pending" && proof.id !== latest, decidedAt: proof.decidedAt?.toISOString() ?? null, decidedBy: proof.decidedByType,
      note: proof.customerNote ?? proof.evidenceNote, uploadId: proof.uploadId,
      previewUrl: proof.previewUploadId ? await this.d.files.signOrderFile({ uploadId: proof.previewUploadId, orderId, variant: "original" }) : null,
    })));
  }

  private record(p: { proofId: string; orderId: string; version: number; uploadId: string; previewUploadId: string | null; tokenHash: string; channel: ProofRecord["sentVia"]; message: string; now: Date }): ProofRecord {
    return {
      id: p.proofId, orderId: p.orderId, version: p.version, uploadId: p.uploadId, previewUploadId: p.previewUploadId, tokenHash: p.tokenHash, sentVia: p.channel,
      sentAt: p.now, message: p.message, decision: "pending", decidedAt: null, decidedIp: null, decidedByType: null, decidedById: null,
      customerNote: null, evidenceNote: null, expiresAt: new Date(p.now.getTime() + PROOF_LINK_TTL_MS), createdAt: p.now,
    };
  }
}
