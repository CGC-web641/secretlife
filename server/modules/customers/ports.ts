import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { District } from "@/shared/districts";
import type { OtpPurpose, OtpState } from "./domain/otp";

export type CustomerStatus = "active" | "disabled" | "deleted";

export interface CustomerRecord {
  readonly id: CustomerId;
  readonly email: string;
  readonly emailVerifiedAt: Date | null;
  readonly fullName: string;
  readonly passwordHash: string;
  readonly status: CustomerStatus;
  /** The owner's reason while banned (disabled). */
  readonly banReason: string | null;
  readonly marketingConsentAt: Date | null;
  readonly termsVersion: string;
  readonly termsAcceptedAt: Date;
  readonly privacyVersion: string;
  readonly lastLoginAt: Date | null;
  readonly createdAt: Date;
}

export interface NewCustomer {
  readonly id: CustomerId;
  readonly email: string;
  readonly fullName: string;
  readonly passwordHash: string;
  readonly termsVersion: string;
  readonly privacyVersion: string;
  readonly marketingConsentVersion: string | null;
  readonly now: Date;
}

/** What an account keeps after deletion: nothing that identifies the person. */
export interface AnonymisedCustomer {
  readonly email: string;
  readonly fullName: string;
  readonly passwordHash: string;
}

/** Customer accounts. Writes take the caller's transaction. */
export interface CustomerRepository {
  findById(db: DbOrTx, id: CustomerId): Promise<CustomerRecord | null>;
  findByEmail(db: DbOrTx, email: string): Promise<CustomerRecord | null>;
  /** @returns false when the email is already taken (concurrent sign-up). */
  insert(tx: Tx, customer: NewCustomer): Promise<boolean>;
  markEmailVerified(tx: Tx, id: CustomerId, now: Date): Promise<void>;
  recordLogin(tx: Tx, id: CustomerId, now: Date): Promise<void>;
  recordFailedLogin(tx: Tx, id: CustomerId, now: Date): Promise<void>;
  setPassword(tx: Tx, id: CustomerId, passwordHash: string, now: Date): Promise<void>;
  setName(tx: Tx, id: CustomerId, fullName: string, now: Date): Promise<void>;
  /** @returns false when another account already uses the email. */
  setEmail(tx: Tx, id: CustomerId, email: string, now: Date): Promise<boolean>;
  /** `version` null withdraws the opt-in. */
  setMarketingConsent(tx: Tx, id: CustomerId, version: string | null, now: Date): Promise<void>;
  /** Active, verified accounts with a current marketing opt-in. */
  listOptedIn(db: DbOrTx): Promise<readonly { readonly id: string; readonly email: string }[]>;
  anonymise(tx: Tx, id: CustomerId, replacement: AnonymisedCustomer, now: Date): Promise<void>;
}

/** The customer's product reviews (the reviews module owns them). */
export interface CustomerReviews {
  /** A ban hides every review by the customer from the shop; an unban shows them again. */
  setAuthorBanned(tx: Tx, customerId: CustomerId, banned: boolean): Promise<void>;
  eraseForCustomer(tx: Tx, customerId: CustomerId): Promise<void>;
  exportForCustomer(db: DbOrTx, customerId: CustomerId): Promise<readonly Record<string, unknown>[]>;
}

/** Newsletter sign-ups of the same person (the marketing module owns the list). */
export interface CustomerNewsletter {
  stopFor(tx: Tx, email: string): Promise<void>;
  forget(tx: Tx, email: string): Promise<void>;
  exportFor(db: DbOrTx, email: string): Promise<Record<string, unknown> | null>;
}

export interface CustomerSessionRecord {
  readonly id: string;
  readonly customerId: CustomerId;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
}

export interface NewCustomerSession {
  readonly id: string;
  readonly idHash: string;
  readonly customerId: CustomerId;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly now: Date;
  readonly expiresAt: Date;
}

/** Customer sessions, looked up by the sha256 of the `__Host-sl_customer` cookie value. */
export interface CustomerSessionRepository {
  insert(tx: Tx, session: NewCustomerSession): Promise<void>;
  findByIdHash(db: DbOrTx, idHash: string): Promise<CustomerSessionRecord | null>;
  /** Not revoked and not past `expires_at`, newest first. */
  listLive(db: DbOrTx, customerId: CustomerId, now: Date): Promise<CustomerSessionRecord[]>;
  touch(db: DbOrTx, id: string, now: Date): Promise<void>;
  /** @returns false when the session isn't this customer's or has already ended. */
  revoke(tx: Tx, customerId: CustomerId, id: string, now: Date): Promise<boolean>;
  revokeAllForCustomer(tx: Tx, customerId: CustomerId, now: Date): Promise<void>;
}

export interface OtpRecord extends OtpState {
  readonly id: string;
  readonly email: string;
  readonly customerId: CustomerId | null;
  readonly purpose: OtpPurpose;
  readonly createdAt: Date;
}

export interface NewOtp {
  readonly id: string;
  readonly email: string;
  readonly customerId: CustomerId | null;
  readonly purpose: OtpPurpose;
  readonly codeHash: string;
  readonly maxAttempts: number;
  readonly expiresAt: Date;
  readonly ip: string | null;
  readonly now: Date;
}

/** Email one-time codes. Only the newest code for (email, purpose) is ever checked. */
export interface OtpRepository {
  insert(tx: Tx, otp: NewOtp): Promise<void>;
  findLatest(db: DbOrTx, email: string, purpose: OtpPurpose): Promise<OtpRecord | null>;
  /** Counts a wrong guess, never past `max_attempts`. */
  recordWrongAttempt(tx: Tx, id: string): Promise<void>;
  /** @returns false when it was already used (two tabs, or a replay). */
  consume(tx: Tx, id: string, now: Date): Promise<boolean>;
}

export interface AddressFields {
  readonly label: string;
  readonly recipientName: string;
  readonly line1: string;
  readonly line2: string | null;
  readonly city: string;
  readonly district: District;
  readonly postalCode: string | null;
}

export interface AddressRecord extends AddressFields {
  readonly id: string;
  readonly customerId: CustomerId;
  readonly isDefault: boolean;
  readonly createdAt: Date;
}

/** Saved delivery addresses. Every method is scoped to the owning customer. */
export interface AddressRepository {
  listForCustomer(db: DbOrTx, customerId: CustomerId): Promise<AddressRecord[]>;
  findForCustomer(db: DbOrTx, customerId: CustomerId, id: string): Promise<AddressRecord | null>;
  insert(tx: Tx, address: AddressFields & { readonly id: string; readonly customerId: CustomerId; readonly isDefault: boolean; readonly now: Date }): Promise<void>;
  /** @returns false when the address isn't this customer's. */
  update(tx: Tx, customerId: CustomerId, change: { readonly id: string; readonly fields: AddressFields; readonly now: Date }): Promise<boolean>;
  /** @returns false when the address isn't this customer's. */
  remove(tx: Tx, customerId: CustomerId, id: string): Promise<boolean>;
  /** Makes `id` the only default (or clears the default when `id` is null). */
  setDefault(tx: Tx, customerId: CustomerId, id: string | null, now: Date): Promise<void>;
  removeAllForCustomer(tx: Tx, customerId: CustomerId): Promise<void>;
}

export interface ConsentRecord {
  readonly purpose: string;
  readonly version: string;
  readonly wording: string;
  readonly grantedAt: Date;
  readonly withdrawnAt: Date | null;
  readonly orderId: string | null;
}

/** PDPA consent history: grants are rows, withdrawals set `withdrawn_at` (never deleted). */
export interface ConsentRepository {
  grantMarketing(tx: Tx, grant: { readonly id: string; readonly customerId: CustomerId; readonly version: string; readonly wording: string; readonly now: Date }): Promise<void>;
  withdrawMarketing(tx: Tx, customerId: CustomerId, now: Date): Promise<void>;
  /** Withdraws every active consent (account deletion). */
  withdrawAll(tx: Tx, customerId: CustomerId, now: Date): Promise<void>;
  listForCustomer(db: DbOrTx, customerId: CustomerId): Promise<ConsentRecord[]>;
}

/**
 * What this module needs from orders (implemented by the orders module, wired in the container),
 * so account deletion and data export never touch order tables directly.
 */
export interface CustomerOrders {
  /** True when an order is still open (unpaid, in the studio, or recently shipped). */
  hasOrdersBlockingDeletion(db: DbOrTx, customerId: CustomerId, now: Date): Promise<boolean>;
  /** Replaces the name, email, phone and address on this customer's orders; keeps the totals. */
  anonymiseForCustomer(tx: Tx, customerId: CustomerId, now: Date): Promise<void>;
  /** Plain summaries for the "download my data" export. */
  exportForCustomer(db: DbOrTx, customerId: CustomerId): Promise<readonly Record<string, unknown>[]>;
  /** The newest orders, for the owner's customer view. */
  summariesForCustomer(db: DbOrTx, customerId: CustomerId, limit: number): Promise<readonly CustomerOrderSummary[]>;
}

export interface CustomerOrderSummary {
  readonly number: string;
  readonly stage: string;
  readonly paymentStatus: string;
  readonly paymentMethod: string;
  readonly totalCents: number;
  readonly placedAt: Date;
}

/** Position after the last row of the staff list (newest first). */
export interface CustomerDirectoryCursor {
  readonly createdAt: Date;
  readonly id: string;
}

/** The owner's customer list (Admin → Customers). */
export interface CustomerDirectory {
  /** Newest first; `q` matches part of the name or email, case-insensitive. */
  search(db: DbOrTx, filter: { readonly q: string | null; readonly status: CustomerStatus | null; readonly cursor: CustomerDirectoryCursor | null; readonly limit: number }): Promise<CustomerRecord[]>;
  /**
   * Bans (disables, with the owner's reason) or re-enables an account; re-enabling clears the reason.
   * @returns false when it is deleted or missing.
   */
  setStatus(tx: Tx, id: CustomerId, change: { readonly status: "active" | "disabled"; readonly banReason: string | null }, now: Date): Promise<boolean>;
}
