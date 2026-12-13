import "server-only";
import { and, asc, count, desc, eq } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { proofs } from "@/server/db/schema";
import type { ProofDecisionWrite, ProofRecord, ProofRepository } from "../ports";

type Row = typeof proofs.$inferSelect;

const toRecord = (row: Row): ProofRecord => ({
  id: row.id, orderId: row.orderId, version: row.version, uploadId: row.uploadId, previewUploadId: row.previewUploadId, tokenHash: row.tokenHash,
  sentVia: row.sentVia, sentAt: row.sentAt, message: row.message, decision: row.decision, decidedAt: row.decidedAt, decidedIp: row.decidedIp,
  decidedByType: row.decidedByType, decidedById: row.decidedById, customerNote: row.customerNote, evidenceNote: row.evidenceNote,
  expiresAt: row.expiresAt, createdAt: row.createdAt,
});

export class DrizzleProofRepository implements ProofRepository {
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
