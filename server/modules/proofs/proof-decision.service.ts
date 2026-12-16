import "server-only";
import type { Clock } from "@/server/adapters/clock";
import { enforceRateLimit, type RateLimiter, type RateLimitRule } from "@/server/adapters/rate-limit/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { Token } from "@/server/domain/token";
import { ConflictError, GoneError, NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import type { OutboxMessage } from "@/server/lib/outbox/outbox";
import { parseInput } from "@/server/lib/validation";
import type { ProofOrderRecord } from "@/server/modules/orders";
import {
  ProofOrderDecisionInput,
  ProofTokenDecisionInput,
  type CustomerProofDto,
  type ProofDecisionChoice,
  type ProofDecisionResultDto,
} from "@/shared/schemas/proofs";
import type { ProofFiles, ProofOrders, ProofRecord, ProofRepository, ProofSettings } from "./ports";

/** Decisions per IP: 20 in 10 minutes. */
export const PROOF_DECISION_RATE_LIMIT: RateLimitRule = { limit: 20, windowSeconds: 10 * 60 };

export interface ProofDecisionDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly rateLimiter: RateLimiter;
  readonly proofs: ProofRepository;
  readonly orders: ProofOrders;
  readonly files: ProofFiles;
  readonly settings: ProofSettings;
}

interface Located {
  readonly proof: ProofRecord;
  readonly order: ProofOrderRecord;
  readonly latest: ProofRecord;
}

const PROOF_NOT_FOUND = "We couldn't find that proof.";
const NEXT_STAGE: Readonly<Record<ProofDecisionChoice, "production" | "designing">> = { approved: "production", changes_requested: "designing" };

function customerOf(rc: RequestContext): CustomerId {
  if (rc.actor.type !== "customer") throw new UnauthorizedError("Please log in to see your proof.");
  return rc.actor.id;
}

/**
 * The customer's side of a proof (prompt 10): view it and approve it or ask for changes. A proof
 * link only identifies the proof; it also needs the owning customer's session, and anyone else
 * gets the same 404 as an unknown link.
 */
export class ProofDecisionService {
  constructor(private readonly d: ProofDecisionDeps) {}

  /**
   * The proof a link points to.
   * @throws UnauthorizedError (no customer session), NotFoundError (unknown, malformed or another
   *   customer's link), GoneError (the customer's own undecided link expired).
   */
  async viewByToken(rc: RequestContext, rawToken: string): Promise<CustomerProofDto> {
    const located = await this.byToken(rc, rawToken);
    if (this.isExpired(located.proof)) throw new GoneError("This proof link has expired. Message us and we'll send a new one.");
    return this.view(located);
  }

  /** The order's latest proof for the account area, or null when none was sent. @throws UnauthorizedError, NotFoundError. */
  async currentForOrder(rc: RequestContext, number: string): Promise<CustomerProofDto | null> {
    const located = await this.byOrder(rc, number);
    return located ? this.view(located) : null;
  }

  /**
   * Approve (the order goes to production) or ask for changes (back to design, with a note of
   * 10–1000 characters) on the proof a link points to. Only the latest pending version of an order
   * still in proof_sent. Records the IP; 20 decisions per IP in 10 minutes.
   * @throws UnauthorizedError, RateLimitedError, ValidationError, NotFoundError, GoneError, ConflictError.
   */
  async decideByToken(rc: RequestContext, raw: unknown): Promise<ProofDecisionResultDto> {
    customerOf(rc);
    await enforceRateLimit(this.d.rateLimiter, `proof-decision:ip:${rc.ip ?? "unknown"}`, PROOF_DECISION_RATE_LIMIT);
    const input = parseInput(ProofTokenDecisionInput, raw);
    return this.decide(rc, await this.byToken(rc, input.token), input);
  }

  /** The same decision on the order's latest proof, from the account area. @throws as `decideByToken`. */
  async decideForOrder(rc: RequestContext, raw: unknown): Promise<ProofDecisionResultDto> {
    customerOf(rc);
    await enforceRateLimit(this.d.rateLimiter, `proof-decision:ip:${rc.ip ?? "unknown"}`, PROOF_DECISION_RATE_LIMIT);
    const input = parseInput(ProofOrderDecisionInput, raw);
    const located = await this.byOrder(rc, input.number);
    if (!located) throw new ConflictError("There's no proof waiting for your answer.");
    return this.decide(rc, located, input);
  }

  private async byToken(rc: RequestContext, rawToken: string): Promise<Located> {
    const customerId = customerOf(rc);
    const token = /^[A-Za-z0-9_-]{43}$/.test(rawToken) ? Token.parse(rawToken) : null;
    const proof = token ? await this.d.proofs.findByTokenHash(this.d.db, await token.hash()) : null;
    const order = proof ? await this.d.orders.find(this.d.db, proof.orderId) : null;
    // Malformed, unknown and someone else's links all look the same.
    if (!proof || order?.customerId !== customerId) throw new NotFoundError(PROOF_NOT_FOUND);
    return { proof, order, latest: (await this.d.proofs.latestForOrder(this.d.db, order.id)) ?? proof };
  }

  private async byOrder(rc: RequestContext, number: string): Promise<Located | null> {
    const order = await this.d.orders.findForCustomer(this.d.db, customerOf(rc), number);
    if (!order) throw new NotFoundError("We couldn't find that order.");
    const latest = await this.d.proofs.latestForOrder(this.d.db, order.id);
    return latest ? { proof: latest, order, latest } : null;
  }

  private isExpired(proof: ProofRecord): boolean {
    return proof.decision === "pending" && this.d.clock.now() >= proof.expiresAt;
  }

  private async view({ proof, order, latest }: Located): Promise<CustomerProofDto> {
    const [revisionsUsed, freeRevisions, items] = await Promise.all([
      this.d.proofs.countChangesRequested(this.d.db, order.id), this.d.settings.freeRevisions(this.d.db), this.d.orders.items(this.d.db, order.id),
    ]);
    const isLatest = proof.id === latest.id;
    return {
      orderNumber: order.number, version: proof.version, sentAt: proof.sentAt.toISOString(),
      previewUrl: proof.previewUploadId ? await this.d.files.signOrderFile({ uploadId: proof.previewUploadId, orderId: order.id, variant: "original" }) : null,
      message: proof.message, decision: proof.decision, decidedAt: proof.decidedAt?.toISOString() ?? null,
      canDecide: isLatest && proof.decision === "pending" && order.stage === "proof_sent" && !this.isExpired(proof),
      isLatest, revisionsUsed, freeRevisions, items,
    };
  }

  private async decide(rc: RequestContext, { proof, order, latest }: Located, input: { readonly decision: ProofDecisionChoice; readonly note?: string | undefined }): Promise<ProofDecisionResultDto> {
    if (proof.id !== latest.id) throw new ConflictError("This proof has been replaced by a newer version.");
    if (proof.decision !== "pending") throw new ConflictError("You've already answered this proof.");
    if (this.isExpired(proof)) throw new GoneError("This proof link has expired. Message us and we'll send a new one.");
    if (order.stage !== "proof_sent") throw new ConflictError("This order isn't waiting for a proof decision any more.");
    const extraRevision = input.decision === "changes_requested" && (await this.d.proofs.countChangesRequested(this.d.db, order.id)) + 1 > (await this.d.settings.freeRevisions(this.d.db));
    const note = input.decision === "changes_requested" ? (input.note ?? null) : null;
    await this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      const decided = await this.d.proofs.markDecided(tx, { id: proof.id, decision: input.decision, decidedAt: now, decidedIp: rc.ip ?? null, decidedByType: "customer", decidedById: customerOf(rc), customerNote: note, evidenceNote: null });
      if (!decided) throw new ConflictError("You've already answered this proof.");
      await this.d.orders.move(tx, rc, {
        order, from: "proof_sent", to: NEXT_STAGE[input.decision], event: `proof.${input.decision}`,
        data: { proofId: proof.id, version: proof.version, ...(note ? { note } : {}) }, audit: { proofId: proof.id, version: proof.version, extraRevision },
        messages: this.messages(proof, order, input.decision, extraRevision),
      });
    });
    return { orderNumber: order.number, decision: input.decision, stage: NEXT_STAGE[input.decision], extraRevision };
  }

  /** The studio hears about every decision; the owner also hears about revisions beyond the free ones. */
  private messages(proof: ProofRecord, order: ProofOrderRecord, decision: ProofDecisionChoice, extraRevision: boolean): OutboxMessage[] {
    const ref = { proofId: proof.id, orderId: order.id, number: order.number, version: proof.version };
    const decided: OutboxMessage = { type: `proof.${decision}`, payload: ref, dedupeKey: `proof.decided:${proof.id}` };
    return extraRevision ? [decided, { type: "alert.proof_extra_revision", payload: ref, dedupeKey: `alert.proof_extra_revision:${proof.id}` }] : [decided];
  }
}
