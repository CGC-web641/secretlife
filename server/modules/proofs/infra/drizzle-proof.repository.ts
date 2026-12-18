import "server-only";
import { and, asc, count, desc, eq, gt, isNull, lt, lte, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DbOrTx, Tx } from "@/server/db/client";
import { proofs } from "@/server/db/schema";
import type { ProofDecisionWrite, ProofRecord, ProofRepository, ReminderCandidate } from "../ports";

type Row = typeof proofs.$inferSelect;

const toRecord = (row: Row): ProofRecord => ({
  id: row.id, orderId: row.orderId, version: row.version, uploadId: row.uploadId, previewUploadId: row.previewUploadId, tokenHash: row.tokenHash,
  sentVia: row.sentVia, sentAt: row.sentAt, message: row.message, decision: row.decision, decidedAt: row.decidedAt, decidedIp: row.decidedIp,
  decidedByType: row.decidedByType, decidedById: row.decidedById, customerNote: row.customerNote, evidenceNote: row.evidenceNote,
  expiresAt: row.expiresAt, createdAt: row.createdAt,
});

const newer = alias(proofs, "newer_proofs");

export class DrizzleProofRepository implements ProofRepository {
  async dueForReminder(db: DbOrTx, o: Parameters<ProofRepository["dueForReminder"]>[1]): Promise<ReminderCandidate[]> {
    const superseded = db.select({ one: sql`1` }).from(newer).where(and(eq(newer.orderId, proofs.orderId), gt(newer.version, proofs.version)));
    return db
      .select({ id: proofs.id, orderId: proofs.orderId, remindersSent: proofs.remindersSent })
      .from(proofs)
      .where(and(
        eq(proofs.decision, "pending"), lte(proofs.sentAt, o.sentBefore), gt(proofs.expiresAt, o.now), lt(proofs.remindersSent, o.maxReminders),
        or(isNull(proofs.lastRemindedAt), lte(proofs.lastRemindedAt, o.remindedBefore)), notExists(superseded),
      ))
      .orderBy(asc(proofs.sentAt), asc(proofs.id))
      .limit(o.limit);
  }

  async markReminded(tx: Tx, proofId: string, update: { readonly expected: number; readonly now: Date }): Promise<boolean> {
    const rows = await tx
      .update(proofs)
      .set({ remindersSent: update.expected + 1, lastRemindedAt: update.now })
      .where(and(eq(proofs.id, proofId), eq(proofs.remindersSent, update.expected), eq(proofs.decision, "pending")))
      .returning({ id: proofs.id });
    return rows.length === 1;
  }

  async insert(tx: Tx, record: ProofRecord): Promise<void> {
    await tx.insert(proofs).values(record);
  }

  async findByTokenHash(db: DbOrTx, tokenHash: string): Promise<ProofRecord | null> {
    const [row] = await db.select().from(proofs).where(eq(proofs.tokenHash, tokenHash)).limit(1);
    return row ? toRecord(row) : null;
  }

  async findById(db: DbOrTx, id: string): Promise<ProofRecord | null> {
    const [row] = await db.select().from(proofs).where(eq(proofs.id, id));
    return row ? toRecord(row) : null;
  }

  async latestForOrder(db: DbOrTx, orderId: string): Promise<ProofRecord | null> {
    const [row] = await db.select().from(proofs).where(eq(proofs.orderId, orderId)).orderBy(desc(proofs.version)).limit(1);
    return row ? toRecord(row) : null;
  }

  async listForOrder(db: DbOrTx, orderId: string): Promise<ProofRecord[]> {
    return (await db.select().from(proofs).where(eq(proofs.orderId, orderId)).orderBy(asc(proofs.version))).map(toRecord);
  }

  async countChangesRequested(db: DbOrTx, orderId: string): Promise<number> {
    const [row] = await db.select({ n: count() }).from(proofs).where(and(eq(proofs.orderId, orderId), eq(proofs.decision, "changes_requested")));
    return row?.n ?? 0;
  }

  async markDecided(tx: Tx, write: ProofDecisionWrite): Promise<boolean> {
    const { id, ...fields } = write;
    const rows = await tx.update(proofs).set(fields).where(and(eq(proofs.id, id), eq(proofs.decision, "pending"))).returning({ id: proofs.id });
    return rows.length === 1;
  }
}
