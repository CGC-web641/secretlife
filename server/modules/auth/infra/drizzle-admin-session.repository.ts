import "server-only";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { adminSessions } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { AdminSessionRecord, AdminSessionRepository, NewAdminSession } from "../ports";

type Row = typeof adminSessions.$inferSelect;

function toRecord(row: Row): AdminSessionRecord {
  return {
    id: row.id,
    userId: row.userId as AdminUserId,
    mfaVerified: row.mfaVerified,
    ip: row.ip,
    userAgent: row.userAgent,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
  };
}

export class DrizzleAdminSessionRepository implements AdminSessionRepository {
  async insert(tx: Tx, s: NewAdminSession): Promise<void> {
    await tx.insert(adminSessions).values({
      id: s.id, idHash: s.idHash, userId: s.userId, mfaVerified: s.mfaVerified, ip: s.ip, userAgent: s.userAgent,
      createdAt: s.now, lastSeenAt: s.now, expiresAt: s.expiresAt,
    });
  }

  async findByIdHash(db: DbOrTx, idHash: string): Promise<AdminSessionRecord | null> {
    const [row] = await db.select().from(adminSessions).where(eq(adminSessions.idHash, idHash));
    return row ? toRecord(row) : null;
  }

  async listLive(db: DbOrTx, userId: AdminUserId, now: Date): Promise<AdminSessionRecord[]> {
    const rows = await db
      .select()
      .from(adminSessions)
      .where(and(eq(adminSessions.userId, userId), isNull(adminSessions.revokedAt), gt(adminSessions.expiresAt, now)))
      .orderBy(desc(adminSessions.lastSeenAt));
    return rows.map(toRecord);
  }

  async touch(db: DbOrTx, id: string, now: Date): Promise<void> {
    await db.update(adminSessions).set({ lastSeenAt: now }).where(and(eq(adminSessions.id, id), isNull(adminSessions.revokedAt)));
  }

  async revoke(tx: Tx, userId: AdminUserId, id: string, now: Date): Promise<boolean> {
    const rows = await tx
      .update(adminSessions)
      .set({ revokedAt: now })
      .where(and(eq(adminSessions.id, id), eq(adminSessions.userId, userId), isNull(adminSessions.revokedAt)))
      .returning({ id: adminSessions.id });
    return rows.length === 1;
  }

  async revokeAllForUser(tx: Tx, userId: AdminUserId, now: Date): Promise<void> {
    await tx
      .update(adminSessions)
      .set({ revokedAt: now })
      .where(and(eq(adminSessions.userId, userId), isNull(adminSessions.revokedAt)));
  }
}
