import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { SecretBox } from "@/server/lib/secret-box";
import { DrizzleProofRepository } from "./infra/drizzle-proof.repository";
import type { ProofFiles, ProofOrders, ProofSettings, ProofStaffGuard } from "./ports";
import { ProofDecisionService } from "./proof-decision.service";
import { ProofSendingService } from "./proof-sending.service";
import { ProofStaffRecorder } from "./proof-staff-recorder";
import { ProofNotesReader } from "./proof-notes";
import { ProofReminderService } from "./proof-reminder.service";

// Public surface of the proofs module (prompt 10). Other code imports only from here.
export { PROOF_DECISION_RATE_LIMIT, ProofDecisionService } from "./proof-decision.service";
export { PROOF_LINK_TTL_MS, proofLink, ProofSendingService } from "./proof-sending.service";
export { ProofStaffRecorder } from "./proof-staff-recorder";
export { ProofNotesReader } from "./proof-notes";
export { MAX_REMINDERS, ProofReminderService, REMINDER_GAP_MS } from "./proof-reminder.service";
export type { ProofFiles, ProofOrderItem, ProofOrders, ProofSettings, ProofStaffGuard } from "./ports";

export interface ProofsServices {
  /** Staff: send proofs, list versions. */
  readonly sending: ProofSendingService;
  /** Customers: view and decide. */
  readonly decisions: ProofDecisionService;
  /** Implements the orders module's `ProofDecisionRecorder` port. */
  readonly forOrders: ProofStaffRecorder;
  /** Implements the notifications module's `NotificationProofs` port. */
  readonly forNotifications: ProofNotesReader;
  /** Jobs (prompt 12): reminders for undecided proofs. */
  readonly reminders: ProofReminderService;
}

export interface ProofsModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly secretBox: SecretBox;
  readonly appUrl: string;
  /** From the auth module. */
  readonly guard: ProofStaffGuard;
  /** From the orders module. */
  readonly orders: ProofOrders;
  /** From the uploads module. */
  readonly files: ProofFiles;
  /** From the settings module. */
  readonly settings: ProofSettings;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createProofsModule(deps: ProofsModuleDeps): ProofsServices {
  const base = extendDeps(deps, { proofs: new DrizzleProofRepository() });
  return {
    sending: new ProofSendingService(base),
    decisions: new ProofDecisionService(base),
    forOrders: new ProofStaffRecorder(base),
    forNotifications: new ProofNotesReader(base),
    reminders: new ProofReminderService(base),
  };
}
