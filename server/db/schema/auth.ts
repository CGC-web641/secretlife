import "server-only";
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, isHex64, isLowerCase, lengthBetween, timestamptz, updatedAt } from "./columns";

// Staff identities (prompt 03). Completely separate from customers: own tables, sessions and cookie.

export const adminRoleEnum = pgEnum("admin_role", ["owner", "designer"]);
export const adminStatusEnum = pgEnum("admin_status", ["invited", "active", "disabled"]);
export const adminTokenPurposeEnum = pgEnum("admin_token_purpose", ["invite", "reset"]);

export const adminUsers = pgTable(
  "admin_users",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: adminRoleEnum("role").notNull(),
    status: adminStatusEnum("status").notNull().default("invited"),
    /** argon2id encoded hash; null until the invite is accepted. */
    passwordHash: text("password_hash"),
    /** AES-256-GCM ciphertext (AUTH_ENCRYPTION_KEY), never the plain secret. */
    totpSecretEnc: text("totp_secret_enc"),
    totpEnabled: boolean("totp_enabled").notNull().default(false),
    /** Last accepted TOTP time step, so a code can't be replayed (prompt 03). */
    totpLastStep: integer("totp_last_step"),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: timestamptz("locked_until"),
    lastLoginAt: timestamptz("last_login_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("admin_users_email_uq").on(t.email),
    check("admin_users_email_lower", isLowerCase(t.email)),
    check("admin_users_name_length", lengthBetween(t.name, 2, 80)),
    check("admin_users_failed_attempts_non_negative", sql`${t.failedAttempts} >= 0`),
    check("admin_users_active_has_password", sql`${t.status} <> 'active' or ${t.passwordHash} is not null`),
    check("admin_users_totp_enabled_has_secret", sql`not ${t.totpEnabled} or ${t.totpSecretEnc} is not null`),
  ],
);

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: id(),
    /** sha256 of the cookie value; the raw id is never stored. */
    idHash: text("id_hash").notNull(),
    userId: uuid("user_id").notNull().references(() => adminUsers.id, { onDelete: "cascade" }),
    mfaVerified: boolean("mfa_verified").notNull().default(false),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: timestamptz("last_seen_at").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    revokedAt: timestamptz("revoked_at"),
  },
  (t) => [
    uniqueIndex("admin_sessions_id_hash_uq").on(t.idHash),
    index("admin_sessions_user_idx").on(t.userId),
    check("admin_sessions_id_hash_format", isHex64(t.idHash)),
  ],
);

export const adminRecoveryCodes = pgTable(
  "admin_recovery_codes",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => adminUsers.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: timestamptz("used_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("admin_recovery_codes_user_idx").on(t.userId),
    uniqueIndex("admin_recovery_codes_user_code_uq").on(t.userId, t.codeHash),
  ],
);

export const adminTokens = pgTable(
  "admin_tokens",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => adminUsers.id, { onDelete: "cascade" }),
    purpose: adminTokenPurposeEnum("purpose").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    usedAt: timestamptz("used_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("admin_tokens_token_hash_uq").on(t.tokenHash),
    index("admin_tokens_user_idx").on(t.userId),
    check("admin_tokens_token_hash_format", isHex64(t.tokenHash)),
  ],
);
