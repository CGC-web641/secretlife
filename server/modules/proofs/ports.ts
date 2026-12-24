import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { OrderEventEntry, ProofOrderRecord, StageMove } from "@/server/modules/orders";
import type { ProofChannel, ProofDecisionChoice } from "@/shared/schemas/proofs";

export type ProofDecision = "pending" | ProofDecisionChoice;

export interface ProofRecord {
  readonly id: string;
  readonly orderId: string;
  readonly version: number;
  readonly uploadId: string;
  readonly previewUploadId: string | null;
  readonly tokenHash: string;
  readonly sentVia: ProofChannel;
  readonly sentAt: Date;
  readonly message: string | null;
  readonly decision: ProofDecision;
  readonly decidedAt: Date | null;
  readonly decidedIp: string | null;
  readonly decidedByType: "customer" | "staff" | null;
  readonly decidedById: string | null;
  readonly customerNote: string | null;
  readonly evidenceNote: string | null;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

export interface ProofDecisionWrite {
  readonly id: string;
  readonly decision: ProofDecisionChoice;
  readonly decidedAt: Date;
  readonly decidedIp: string | null;
  readonly decidedByType: "customer" | "staff";
  readonly decidedById: string;
  readonly customerNote: string | null;
  readonly evidenceNote: string | null;
}

/** A proof the reminder job may nudge the customer about. */
export interface ReminderCandidate {
  readonly id: string;
  readonly orderId: string;
  readonly remindersSent: number;
}

/** The `proofs` table. */
export interface ProofRepository {
  /**
   * Undecided proofs that are their order's latest version, sent on or before `sentBefore`, with a
   * live link, fewer than `maxReminders` reminders and none since `remindedBefore`. Oldest first.
   */
  dueForReminder(db: DbOrTx, options: { readonly now: Date; readonly sentBefore: Date; readonly remindedBefore: Date; readonly maxReminders: number; readonly limit: number }): Promise<ReminderCandidate[]>;
  /** Counts a reminder, only if the count is still `expected` (so two runs can't both send it). */
  markReminded(tx: Tx, proofId: string, update: { readonly expected: number; readonly now: Date }): Promise<boolean>;
  insert(tx: Tx, record: ProofRecord): Promise<void>;
  findByTokenHash(db: DbOrTx, tokenHash: string): Promise<ProofRecord | null>;
  findById(db: DbOrTx, id: string): Promise<ProofRecord | null>;
  /** The highest version of the order's proofs, or null. */
  latestForOrder(db: DbOrTx, orderId: string): Promise<ProofRecord | null>;
  /** Every version, oldest first. */
  listForOrder(db: DbOrTx, orderId: string): Promise<ProofRecord[]>;
  /** Versions on which changes were requested (by the customer or recorded by staff). */
  countChangesRequested(db: DbOrTx, orderId: string): Promise<number>;
  /** pending → decided. False when it was decided already (someone else got there first). */
  markDecided(tx: Tx, write: ProofDecisionWrite): Promise<boolean>;
}

/** An order line as the proof page shows it. */
export interface ProofOrderItem {
  readonly productName: string;
  readonly sizeLabel: string;
  readonly colourName: string | null;
  /** Null when the product offered no frame types (and on older orders). */
  readonly frameTypeName: string | null;
  readonly qty: number;
}

/** Orders, as the proofs module needs them (the orders module's `ProofOrderAccess`). */
export interface ProofOrders {
  find(db: DbOrTx, orderId: string): Promise<ProofOrderRecord | null>;
  findForCustomer(db: DbOrTx, customerId: CustomerId, number: string): Promise<ProofOrderRecord | null>;
  items(db: DbOrTx, orderId: string): Promise<readonly ProofOrderItem[]>;
  move(tx: Tx, rc: RequestContext, move: StageMove): Promise<void>;
  record(tx: Tx, rc: RequestContext, entry: OrderEventEntry): Promise<void>;
}

/** Proof files (the uploads module's `ProofMediaService`). */
export interface ProofFiles {
  createPreview(rc: RequestContext, input: { readonly uploadId: string; readonly orderId: string }): Promise<{ readonly previewUploadId: string | null; readonly mime: string }>;
  signOrderFile(input: { readonly uploadId: string; readonly orderId: string; readonly variant: "original" | "thumb" }): Promise<string | null>;
}

/** The `free_revisions` setting (the settings module). */
export interface ProofSettings {
  freeRevisions(db: DbOrTx): Promise<number>;
}

/** Staff authorization (the auth module's AdminGuard satisfies it). */
export interface ProofStaffGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<{ readonly id: string; readonly role: AdminRole }>;
}
