import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError } from "@/server/lib/errors";
import type { ProofDecisionRecorder } from "@/server/modules/orders";
import type { ProofRepository } from "./ports";

/**
 * Implements the orders module's `ProofDecisionRecorder`: when staff record the customer's answer
 * (given on WhatsApp, say), the current pending proof is marked decided by staff with the note as
 * evidence, inside the same transaction as the stage change.
 */
export class ProofStaffRecorder implements ProofDecisionRecorder {
  constructor(private readonly d: { readonly clock: Clock; readonly proofs: ProofRepository }) {}

  async recordStaffDecision(tx: Tx, rc: RequestContext, input: { readonly orderId: string; readonly decision: "approved" | "changes_requested"; readonly note: string }): Promise<void> {
    if (rc.actor.type !== "admin") throw new ForbiddenError();
    const latest = await this.d.proofs.latestForOrder(tx, input.orderId);
    // No proof in the system (sent before the site had proofs), or already decided: nothing to mark.
    if (latest?.decision !== "pending") return;
    await this.d.proofs.markDecided(tx, {
      id: latest.id, decision: input.decision, decidedAt: this.d.clock.now(), decidedIp: rc.ip ?? null,
      decidedByType: "staff", decidedById: rc.actor.id, customerNote: null, evidenceNote: input.note,
    });
  }
}
