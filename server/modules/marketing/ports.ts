import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { CampaignContent } from "@/shared/schemas/marketing";

// Ports of the marketing module. Customers, staff, settings, images and the outbox belong to other modules.

export interface AudienceMember {
  readonly id: string;
  readonly email: string;
}

export interface SubscriberRecord extends AudienceMember {
  readonly consentVersion: string;
  readonly consentWording: string;
  readonly requestedAt: Date;
  readonly confirmedAt: Date | null;
  readonly unsubscribedAt: Date | null;
}

export interface SubscriberRepository {
  findById(db: DbOrTx, id: string): Promise<SubscriberRecord | null>;
  findByEmail(db: DbOrTx, email: string): Promise<SubscriberRecord | null>;
  /** Records a sign-up request: a new row, or a newer request on the same address. Returns the row's id. */
  request(tx: Tx, request: { readonly id: string; readonly email: string; readonly version: string; readonly wording: string; readonly now: Date }): Promise<string>;
  confirm(tx: Tx, id: string, now: Date): Promise<void>;
  /** False when the address has no active subscription. */
  unsubscribe(tx: Tx, email: string, now: Date): Promise<boolean>;
  remove(tx: Tx, email: string): Promise<void>;
  /** Confirmed and not unsubscribed. */
  active(db: DbOrTx): Promise<readonly AudienceMember[]>;
  /** Deletes requests never confirmed that were made before `before`; returns how many. */
  deleteUnconfirmed(db: DbOrTx, before: Date, limit: number): Promise<number>;
}

export interface CampaignRecord extends CampaignContent {
  readonly id: string;
  readonly recipients: number;
  readonly sent: number;
  readonly createdAt: Date;
  readonly stoppedAt: Date | null;
}

export interface CampaignRepository {
  /** False when the id exists already (the same form sent twice). */
  insert(tx: Tx, campaign: CampaignContent & { readonly id: string; readonly recipients: number; readonly by: string; readonly now: Date }): Promise<boolean>;
  find(db: DbOrTx, id: string): Promise<CampaignRecord | null>;
  newest(db: DbOrTx, limit: number): Promise<readonly CampaignRecord[]>;
  /** Adds one to the number of emails sent. */
  countSent(db: DbOrTx, id: string): Promise<void>;
  /** False when it was stopped already or doesn't exist. */
  stop(tx: Tx, id: string, now: Date): Promise<boolean>;
}

/** Customers who opted in to marketing on their account. Implemented by the customers module. */
export interface MarketingCustomers {
  /** Active, verified accounts with a current opt-in. */
  optedIn(db: DbOrTx): Promise<readonly AudienceMember[]>;
  /** The address while the opt-in stands, or null. */
  optedInEmail(db: DbOrTx, customerId: string): Promise<string | null>;
  /** The address of an account that still exists, opted in or not (for an old unsubscribe link). */
  email(db: DbOrTx, customerId: string): Promise<string | null>;
  /** Withdraws the opt-in of the account with this address, if there is one; audited. */
  withdraw(tx: Tx, rc: RequestContext, email: string): Promise<void>;
}

export interface CampaignLimits {
  readonly dailyLimit: number;
  readonly quietHoursEnabled: boolean;
  readonly supportEmail: string;
}

export interface MarketingSettings {
  campaignLimits(db: DbOrTx): Promise<CampaignLimits>;
}

export interface MarketingImages {
  catalogImageUrl(uploadId: string): Promise<string | null>;
}

export interface MarketingStaff {
  contact(db: DbOrTx, userId: string): Promise<{ readonly email: string } | null>;
}

export interface MarketingGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<{ readonly id: string }>;
}

/** The queued campaign emails. Implemented by the notifications module, which owns delivery from the outbox. */
export interface CampaignQueue {
  drain(
    type: string,
    handle: (payload: Readonly<Record<string, unknown>>) => Promise<void>,
    options: { readonly limit: number; readonly alertOnDead?: boolean },
  ): Promise<{ readonly done: number; readonly retrying: number; readonly dead: number }>;
  /** How many of a type were finished at or after `since`. */
  doneSince(type: string, since: Date): Promise<number>;
}
