import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminUserId } from "@/server/domain/ids";
import type { AdminRole } from "@/server/domain/request-context";

export type AdminStatus = "invited" | "active" | "disabled";
export type AdminTokenPurpose = "invite" | "reset";

export interface AdminUserRecord {
  readonly id: AdminUserId;
  readonly email: string;
  readonly name: string;
  readonly role: AdminRole;
  readonly status: AdminStatus;
  readonly passwordHash: string | null;
  readonly totpSecretEnc: string | null;
  readonly totpEnabled: boolean;
  readonly totpLastStep: number | null;
  readonly lastLoginAt: Date | null;
  readonly createdAt: Date;
}

export interface NewAdminUser {
  readonly id: AdminUserId;
  readonly email: string;
  readonly name: string;
  readonly role: AdminRole;
  readonly now: Date;
}

/** Staff accounts. Writes take the caller's transaction. */
export interface AdminUserRepository {
  findById(db: DbOrTx, id: AdminUserId): Promise<AdminUserRecord | null>;
  findByEmail(db: DbOrTx, email: string): Promise<AdminUserRecord | null>;
  listAll(db: DbOrTx): Promise<AdminUserRecord[]>;
  insertInvited(tx: Tx, user: NewAdminUser): Promise<void>;
  /** Sets the password and makes the account active (invite accepted or password reset). */
  setPassword(tx: Tx, id: AdminUserId, passwordHash: string, now: Date): Promise<void>;
  /** Stores a not-yet-confirmed TOTP secret; 2FA stays off until `enableTotp`. */
  setPendingTotpSecret(tx: Tx, id: AdminUserId, secretEnc: string, now: Date): Promise<void>;
  enableTotp(tx: Tx, id: AdminUserId, step: number, now: Date): Promise<void>;
  /**
   * Records the TOTP step just used, only if it is newer than the stored one.
   * @returns false when another request already used this or a later step (replay).
   */
  advanceTotpStep(tx: Tx, id: AdminUserId, step: number, now: Date): Promise<boolean>;
  recordLogin(tx: Tx, id: AdminUserId, now: Date): Promise<void>;
  setRole(tx: Tx, id: AdminUserId, role: AdminRole, now: Date): Promise<void>;
  setStatus(tx: Tx, id: AdminUserId, status: AdminStatus, now: Date): Promise<void>;
  /** Ids of active owners, locked (`FOR UPDATE`) so two owners can't remove each other at once. */
  lockActiveOwnerIds(tx: Tx): Promise<AdminUserId[]>;
  countOwners(db: DbOrTx): Promise<number>;
}

export interface AdminSessionRecord {
  readonly id: string;
  readonly userId: AdminUserId;
  readonly mfaVerified: boolean;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
}

export interface NewAdminSession {
  readonly id: string;
  readonly idHash: string;
  readonly userId: AdminUserId;
  readonly mfaVerified: boolean;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly now: Date;
  readonly expiresAt: Date;
}

/** Staff sessions, looked up by the sha256 of the cookie value. */
export interface AdminSessionRepository {
  insert(tx: Tx, session: NewAdminSession): Promise<void>;
  findByIdHash(db: DbOrTx, idHash: string): Promise<AdminSessionRecord | null>;
  /** Live (not revoked, not expired) sessions of one user, newest first. */
  listLive(db: DbOrTx, userId: AdminUserId, now: Date): Promise<AdminSessionRecord[]>;
  touch(db: DbOrTx, id: string, now: Date): Promise<void>;
  /** @returns false when no live session of this user has that id. */
  revoke(tx: Tx, userId: AdminUserId, id: string, now: Date): Promise<boolean>;
  revokeAllForUser(tx: Tx, userId: AdminUserId, now: Date): Promise<void>;
}

/** One-time 2FA recovery codes, stored hashed. */
export interface RecoveryCodeRepository {
  /** Replaces any earlier codes of this user. */
  replaceAll(tx: Tx, userId: AdminUserId, codeHashes: readonly string[], now: Date): Promise<void>;
  /** Marks an unused code used. @returns false when there is no such unused code. */
  consume(tx: Tx, userId: AdminUserId, codeHash: string, now: Date): Promise<boolean>;
}

export interface AdminTokenRecord {
  readonly id: string;
  readonly userId: AdminUserId;
  readonly purpose: AdminTokenPurpose;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
}

/** Invite and password-reset tokens, stored as sha256. */
export interface AdminTokenRepository {
  /** Inserts a token and drops this user's older unused tokens of the same purpose. */
  issue(
    tx: Tx,
    token: { readonly id: string; readonly userId: AdminUserId; readonly purpose: AdminTokenPurpose; readonly tokenHash: string; readonly now: Date; readonly expiresAt: Date },
  ): Promise<void>;
  /** Locks the token row so it can be used only once. */
  findForUpdate(tx: Tx, tokenHash: string, purpose: AdminTokenPurpose): Promise<AdminTokenRecord | null>;
  markUsed(tx: Tx, id: string, now: Date): Promise<void>;
}
