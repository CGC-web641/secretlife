import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import type { OutboxStatus } from "@/shared/schemas/notifications";

// Ports of the notifications module. Other modules satisfy the lookups (orders, customers, staff,
// settings); this module never reads their tables.

/** What customer messages may say about an order. No address, phone, photos or personalisation. */
export interface OrderNotice {
  readonly id: string;
  readonly number: string;
  readonly contactName: string;
  readonly contactEmail: string;
  readonly paymentMethod: "card" | "bank";
  readonly totalCents: number;
  readonly items: readonly { readonly productName: string; readonly qty: number }[];
  readonly shipment: { readonly courier: string; readonly tracking: string; readonly trackingUrl: string | null } | null;
}

export interface NotificationOrders {
  notice(db: DbOrTx, orderId: string): Promise<OrderNotice | null>;
}

export interface NotificationCustomers {
  /** Null once the account is deleted: nothing is sent. */
  contact(db: DbOrTx, customerId: string): Promise<{ readonly email: string; readonly fullName: string } | null>;
}

export interface NotificationStaff {
  contact(db: DbOrTx, userId: string): Promise<{ readonly email: string; readonly name: string } | null>;
}

export interface NotificationProofs {
  /** The customer's change request on a decided proof, or null. */
  decisionNote(db: DbOrTx, proofId: string): Promise<string | null>;
}

export interface NotificationNewsletter {
  /** Where a sign-up's confirmation goes and its signed link; null when there is nothing to confirm. */
  confirmation(db: DbOrTx, subscriberId: string): Promise<{ readonly email: string; readonly confirmUrl: string } | null>;
}

export interface BankDetails {
  readonly bank: string;
  readonly branch: string;
  readonly accountName: string;
  readonly accountNumber: string;
}

export interface NotificationConfig {
  readonly supportEmail: string;
  /** E.164. */
  readonly whatsappNumber: string;
  readonly googleReviewUrl: string | null;
  readonly quietHoursEnabled: boolean;
  readonly bankDetails: BankDetails;
}

export interface NotificationSettingsSource {
  config(db: DbOrTx): Promise<NotificationConfig>;
}

/** Owner check (the auth module's AdminGuard). */
export interface NotificationGuard {
  requireRole(rc: RequestContext, ...roles: readonly ("owner" | "designer")[]): Promise<unknown>;
}

export interface OutboxRecord {
  readonly id: string;
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly status: OutboxStatus;
  readonly attempts: number;
  readonly nextAttemptAt: Date;
  readonly lastError: string | null;
  readonly dedupeKey: string | null;
  readonly createdAt: Date;
  readonly sentAt: Date | null;
}

export interface OutboxFailure {
  readonly attempts: number;
  readonly status: "pending" | "dead";
  readonly nextAttemptAt: Date;
  readonly lastError: string;
}

/** The outbox table, seen from the delivery side. */
export interface OutboxStore {
  /**
   * Locks due `pending` rows (and `processing` rows whose lease ran out) with `FOR UPDATE SKIP
   * LOCKED`, oldest first, marks them `processing` until `leaseUntil` and returns them.
   */
  /** Due rows, locked SKIP LOCKED and leased: all but `skipTypes`, or only `onlyTypes` when given. */
  claimDue(tx: Tx, options: { readonly now: Date; readonly limit: number; readonly leaseUntil: Date; readonly skipTypes: readonly string[]; readonly onlyTypes?: readonly string[] }): Promise<OutboxRecord[]>;
  markSent(db: DbOrTx, id: string, options: { readonly now: Date; readonly payload: Readonly<Record<string, unknown>> }): Promise<void>;
  markFailed(db: DbOrTx, id: string, failure: OutboxFailure): Promise<void>;
  /** Puts a claimed row back without counting an attempt (quiet hours). */
  postpone(db: DbOrTx, id: string, until: Date): Promise<void>;
  list(db: DbOrTx, options: { readonly status?: OutboxStatus | undefined; readonly before?: { readonly createdAt: Date; readonly id: string } | undefined; readonly limit: number }): Promise<OutboxRecord[]>;
  counts(db: DbOrTx): Promise<Record<OutboxStatus, number>>;
  /** How many messages of `type` were finished at or after `since`. */
  countSentSince(db: DbOrTx, type: string, since: Date): Promise<number>;
  /** A dead row back to pending with a fresh attempt count. False when it isn't dead. */
  revive(tx: Tx, id: string, now: Date): Promise<boolean>;
}
