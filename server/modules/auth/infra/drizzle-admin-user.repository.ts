import "server-only";
import { and, asc, count, eq, isNull, lt, or } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { adminUsers } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { AdminRole } from "@/server/domain/request-context";
import type { AdminStatus, AdminUserRecord, AdminUserRepository, NewAdminUser } from "../ports";

type Row = typeof adminUsers.$inferSelect;

function toRecord(row: Row): AdminUserRecord {
  return {
    id: row.id as AdminUserId,
    email: row.email,
    name: row.name,
    role: row.role,
    status: row.status,
    passwordHash: row.passwordHash,
    totpSecretEnc: row.totpSecretEnc,
    totpEnabled: row.totpEnabled,
    totpLastStep: row.totpLastStep,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
  };
}

export class DrizzleAdminUserRepository implements AdminUserRepository {
  async findById(db: DbOrTx, id: AdminUserId): Promise<AdminUserRecord | null> {
    const [row] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
    return row ? toRecord(row) : null;
  }

  async findByEmail(db: DbOrTx, email: string): Promise<AdminUserRecord | null> {
    const [row] = await db.select().from(adminUsers).where(eq(adminUsers.email, email.toLowerCase()));
    return row ? toRecord(row) : null;
  }

  async listAll(db: DbOrTx): Promise<AdminUserRecord[]> {
    const rows = await db.select().from(adminUsers).orderBy(asc(adminUsers.name), asc(adminUsers.email));
    return rows.map(toRecord);
  }

  async insertInvited(tx: Tx, user: NewAdminUser): Promise<void> {
    await tx.insert(adminUsers).values({
      id: user.id, email: user.email.toLowerCase(), name: user.name, role: user.role,
      status: "invited", createdAt: user.now, updatedAt: user.now,
    });
  }

  async setPassword(tx: Tx, id: AdminUserId, passwordHash: string, now: Date): Promise<void> {
    await tx.update(adminUsers).set({ passwordHash, status: "active", updatedAt: now }).where(eq(adminUsers.id, id));
  }

  async setPendingTotpSecret(tx: Tx, id: AdminUserId, secretEnc: string, now: Date): Promise<void> {
    await tx
      .update(adminUsers)
      .set({ totpSecretEnc: secretEnc, totpEnabled: false, totpLastStep: null, updatedAt: now })
      .where(eq(adminUsers.id, id));
  }

  async enableTotp(tx: Tx, id: AdminUserId, step: number, now: Date): Promise<void> {
    await tx.update(adminUsers).set({ totpEnabled: true, totpLastStep: step, updatedAt: now }).where(eq(adminUsers.id, id));
  }

  async advanceTotpStep(tx: Tx, id: AdminUserId, step: number, now: Date): Promise<boolean> {
    const updated = await tx
      .update(adminUsers)
      .set({ totpLastStep: step, updatedAt: now })
      .where(and(eq(adminUsers.id, id), or(isNull(adminUsers.totpLastStep), lt(adminUsers.totpLastStep, step))))
      .returning({ id: adminUsers.id });
    return updated.length === 1;
  }

  async recordLogin(tx: Tx, id: AdminUserId, now: Date): Promise<void> {
    await tx.update(adminUsers).set({ lastLoginAt: now, updatedAt: now }).where(eq(adminUsers.id, id));
  }

  async setRole(tx: Tx, id: AdminUserId, role: AdminRole, now: Date): Promise<void> {
    await tx.update(adminUsers).set({ role, updatedAt: now }).where(eq(adminUsers.id, id));
  }

  async setStatus(tx: Tx, id: AdminUserId, status: AdminStatus, now: Date): Promise<void> {
    await tx.update(adminUsers).set({ status, updatedAt: now }).where(eq(adminUsers.id, id));
  }

  async lockActiveOwnerIds(tx: Tx): Promise<AdminUserId[]> {
    const rows = await tx
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(and(eq(adminUsers.role, "owner"), eq(adminUsers.status, "active")))
      .for("update");
    return rows.map((row) => row.id as AdminUserId);
  }

  async countOwners(db: DbOrTx): Promise<number> {
    const [row] = await db.select({ n: count() }).from(adminUsers).where(eq(adminUsers.role, "owner"));
    return row?.n ?? 0;
  }
}
