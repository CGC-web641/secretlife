import "server-only";
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { SRI_LANKA_DISTRICTS } from "@/shared/districts";
import { createdAt, id, isHex64, isLowerCase, lengthBetween, timestamptz, updatedAt } from "./columns";

// Customer accounts (prompt 03B): a verified account is required to check out.
// Account deletion anonymises the row; it is never deleted while orders reference it.

export const customerStatusEnum = pgEnum("customer_status", ["active", "disabled", "deleted"]);
export const otpPurposeEnum = pgEnum("otp_purpose", ["verify_email", "reset_password", "change_email"]);
export const districtEnum = pgEnum("lk_district", SRI_LANKA_DISTRICTS);

export const customers = pgTable(
  "customers",
  {
    id: id(),
    email: text("email").notNull(),
    emailVerifiedAt: timestamptz("email_verified_at"),
    fullName: text("full_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    status: customerStatusEnum("status").notNull().default("active"),
    /** Why the owner banned (disabled) the account; staff-only, cleared on unban and on deletion. */
    banReason: text("ban_reason"),
    /** Current marketing opt-in. The full grant/withdraw history is in `consents`. */
    marketingConsentAt: timestamptz("marketing_consent_at"),
    marketingConsentVersion: text("marketing_consent_version"),
    termsVersion: text("terms_version").notNull(),
    termsAcceptedAt: timestamptz("terms_accepted_at").notNull(),
    privacyVersion: text("privacy_version").notNull(),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: timestamptz("locked_until"),
    lastLoginAt: timestamptz("last_login_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamptz("deleted_at"),
  },
  (t) => [
    uniqueIndex("customers_email_uq").on(t.email),
    // Dashboard sign-ups and the admin customer list, newest first (prompt 13).
    index("customers_created_at_idx").on(t.createdAt, t.id),
    check("customers_email_lower", isLowerCase(t.email)),
    check("customers_full_name_length", lengthBetween(t.fullName, 2, 80)),
    check("customers_failed_logins_non_negative", sql`${t.failedLogins} >= 0`),
    check(
      "customers_marketing_consent_pair",
      sql`(${t.marketingConsentAt} is null) = (${t.marketingConsentVersion} is null)`,
    ),
    check("customers_ban_reason_length", sql`${t.banReason} is null or char_length(${t.banReason}) between 3 and 300`),
    check("customers_deleted_has_time", sql`(${t.status} = 'deleted') = (${t.deletedAt} is not null)`),
  ],
);

export const customerAddresses = pgTable(
  "customer_addresses",
  {
    id: id(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    recipientName: text("recipient_name").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city").notNull(),
    district: districtEnum("district").notNull(),
    postalCode: text("postal_code"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("customer_addresses_customer_idx").on(t.customerId),
    // At most one default address per customer. The 5-address limit is enforced in the service.
    uniqueIndex("customer_addresses_one_default_uq").on(t.customerId).where(sql`${t.isDefault}`),
    check("customer_addresses_label_length", lengthBetween(t.label, 1, 30)),
    check("customer_addresses_recipient_length", lengthBetween(t.recipientName, 2, 80)),
    check("customer_addresses_line1_length", lengthBetween(t.line1, 3, 120)),
    check("customer_addresses_line2_length", sql`${t.line2} is null or char_length(${t.line2}) <= 120`),
    check("customer_addresses_city_length", lengthBetween(t.city, 2, 60)),
    check("customer_addresses_postal_code", sql`${t.postalCode} ~ '^[0-9]{5}$'`),
  ],
);

export const customerSessions = pgTable(
  "customer_sessions",
  {
    id: id(),
    /** sha256 of the `__Host-sl_customer` cookie value; the raw id is never stored. */
    idHash: text("id_hash").notNull(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: timestamptz("last_seen_at").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    revokedAt: timestamptz("revoked_at"),
  },
  (t) => [
    uniqueIndex("customer_sessions_id_hash_uq").on(t.idHash),
    index("customer_sessions_customer_idx").on(t.customerId),
    check("customer_sessions_id_hash_format", isHex64(t.idHash)),
  ],
);

export const emailOtps = pgTable(
  "email_otps",
  {
    id: id(),
    email: text("email").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    purpose: otpPurposeEnum("purpose").notNull(),
    /** HMAC-SHA256 (AUTH_SECRET) of the 6-digit code, hex. Never the plain code. */
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    expiresAt: timestamptz("expires_at").notNull(),
    consumedAt: timestamptz("consumed_at"),
    createdAt: createdAt(),
    ip: text("ip"),
  },
  (t) => [
    index("email_otps_lookup_idx").on(t.email, t.purpose, t.createdAt.desc()),
    check("email_otps_email_lower", isLowerCase(t.email)),
    check("email_otps_code_hash_format", isHex64(t.codeHash)),
    check("email_otps_attempts_range", sql`${t.attempts} >= 0 and ${t.attempts} <= ${t.maxAttempts}`),
    check("email_otps_max_attempts_positive", sql`${t.maxAttempts} > 0`),
  ],
);
