import "server-only";
import { and, asc, count, desc, eq, gte, inArray, lt, lte, notInArray, or, type SQL } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { outbox } from "@/server/db/schema";
import { OUTBOX_STATUSES, type OutboxStatus } from "@/shared/schemas/notifications";
import type { OutboxFailure, OutboxRecord, OutboxStore } from "../ports";

type Row = typeof outbox.$inferSelect;

const toRecord = (row: Row): OutboxRecord => ({
  id: row.id, type: row.type, payload: row.payload, status: row.status, attempts: row.attempts, nextAttemptAt: row.nextAttemptAt,
  lastError: row.lastError, dedupeKey: row.dedupeKey, createdAt: row.createdAt, sentAt: row.sentAt,
});

export class DrizzleOutboxStore implements OutboxStore {
  async claimDue(tx: Tx, options: Parameters<OutboxStore["claimDue"]>[1]): Promise<OutboxRecord[]> {
    const due: SQL[] = [inArray(outbox.status, ["pending", "processing"]), lte(outbox.nextAttemptAt, options.now)];
    if (options.skipTypes.length > 0) due.push(notInArray(outbox.type, [...options.skipTypes]));
    if (options.onlyTypes) due.push(inArray(outbox.type, [...options.onlyTypes]));
    // Rows another processor holds are skipped, not waited for: two runs never take the same row.
    const rows = await tx.select().from(outbox).where(and(...due)).orderBy(asc(outbox.createdAt), asc(outbox.id)).limit(options.limit).for("update", { skipLocked: true });
    if (rows.length === 0) return [];
    await tx.update(outbox).set({ status: "processing", nextAttemptAt: options.leaseUntil }).where(inArray(outbox.id, rows.map((row) => row.id)));
    return rows.map((row) => toRecord({ ...row, status: "processing", nextAttemptAt: options.leaseUntil }));
  }

  async markSent(db: DbOrTx, id: string, options: { readonly now: Date; readonly payload: Readonly<Record<string, unknown>> }): Promise<void> {
    await db.update(outbox).set({ status: "sent", sentAt: options.now, payload: { ...options.payload }, lastError: null }).where(eq(outbox.id, id));
  }

  async markFailed(db: DbOrTx, id: string, failure: OutboxFailure): Promise<void> {
    await db.update(outbox).set({ status: failure.status, attempts: failure.attempts, nextAttemptAt: failure.nextAttemptAt, lastError: failure.lastError }).where(eq(outbox.id, id));
  }

  async postpone(db: DbOrTx, id: string, until: Date): Promise<void> {
    await db.update(outbox).set({ status: "pending", nextAttemptAt: until }).where(eq(outbox.id, id));
  }

  async list(db: DbOrTx, options: Parameters<OutboxStore["list"]>[1]): Promise<OutboxRecord[]> {
    const where: (SQL | undefined)[] = [];
    if (options.status) where.push(eq(outbox.status, options.status));
    const before = options.before;
    if (before) where.push(or(lt(outbox.createdAt, before.createdAt), and(eq(outbox.createdAt, before.createdAt), lt(outbox.id, before.id))));
    const rows = await db.select().from(outbox).where(and(...where)).orderBy(desc(outbox.createdAt), desc(outbox.id)).limit(options.limit);
    return rows.map(toRecord);
  }

  async counts(db: DbOrTx): Promise<Record<OutboxStatus, number>> {
    const rows = await db.select({ status: outbox.status, n: count() }).from(outbox).groupBy(outbox.status);
    const out = Object.fromEntries(OUTBOX_STATUSES.map((s) => [s, 0])) as Record<OutboxStatus, number>;
    for (const row of rows) out[row.status] = row.n;
    return out;
  }

  async countSentSince(db: DbOrTx, type: string, since: Date): Promise<number> {
    const [row] = await db.select({ n: count() }).from(outbox).where(and(eq(outbox.type, type), gte(outbox.sentAt, since)));
    return row?.n ?? 0;
  }

  async revive(tx: Tx, id: string, now: Date): Promise<boolean> {
    const rows = await tx.update(outbox).set({ status: "pending", attempts: 0, nextAttemptAt: now, lastError: null }).where(and(eq(outbox.id, id), eq(outbox.status, "dead"))).returning({ id: outbox.id });
    return rows.length > 0;
  }
}
