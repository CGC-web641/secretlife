import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import type { Random } from "@/server/adapters/random";
import type { Tx } from "@/server/db/client";
import { adminRecoveryCodes, adminTokens } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { AdminTokenPurpose, AdminTokenRecord, AdminTokenRepository, RecoveryCodeRepository } from "../ports";

export class DrizzleRecoveryCodeRepository implements RecoveryCodeRepository {
  constructor(private readonly random: Random) {}

  async replaceAll(tx: Tx, userId: AdminUserId, codeHashes: readonly string[], now: Date): Promise<void> {
    await tx.delete(adminRecoveryCodes).where(eq(adminRecoveryCodes.userId, userId));
    await tx.insert(adminRecoveryCodes).values(
      codeHashes.map((codeHash) => ({ id: this.random.uuid(), userId, codeHash, createdAt: now })),
    );
  }

  async consume(tx: Tx, userId: AdminUserId, codeHash: string, now: Date): Promise<boolean> {
    const rows = await tx
      .update(adminRecoveryCodes)
      .set({ usedAt: now })
      .where(and(eq(adminRecoveryCodes.userId, userId), eq(adminRecoveryCodes.codeHash, codeHash), isNull(adminRecoveryCodes.usedAt)))
      .returning({ id: adminRecoveryCodes.id });
    return rows.length === 1;
  }
}

export class DrizzleAdminTokenRepository implements AdminTokenRepository {
  async issue(
    tx: Tx,
    token: { id: string; userId: AdminUserId; purpose: AdminTokenPurpose; tokenHash: string; now: Date; expiresAt: Date },
  ): Promise<void> {
    await tx
      .delete(adminTokens)
      .where(and(eq(adminTokens.userId, token.userId), eq(adminTokens.purpose, token.purpose), isNull(adminTokens.usedAt)));
    await tx.insert(adminTokens).values({
      id: token.id, userId: token.userId, purpose: token.purpose, tokenHash: token.tokenHash,
      expiresAt: token.expiresAt, createdAt: token.now,
    });
  }

  async findForUpdate(tx: Tx, tokenHash: string, purpose: AdminTokenPurpose): Promise<AdminTokenRecord | null> {
    const [row] = await tx
      .select()
      .from(adminTokens)
      .where(and(eq(adminTokens.tokenHash, tokenHash), eq(adminTokens.purpose, purpose)))
      .for("update");
    if (!row) return null;
    return { id: row.id, userId: row.userId as AdminUserId, purpose: row.purpose, expiresAt: row.expiresAt, usedAt: row.usedAt };
  }

  async markUsed(tx: Tx, id: string, now: Date): Promise<void> {
    await tx.update(adminTokens).set({ usedAt: now }).where(eq(adminTokens.id, id));
  }
}
