import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { ProofRepository } from "./ports";

/** The notifications module's `NotificationProofs` port: the customer's change request, for the studio's email. */
export class ProofNotesReader {
  constructor(private readonly d: { readonly proofs: ProofRepository }) {}

  async decisionNote(db: DbOrTx, proofId: string): Promise<string | null> {
    return (await this.d.proofs.findById(db, proofId))?.customerNote ?? null;
  }
}
