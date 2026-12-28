import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { Cursor } from "@/server/lib/pagination";
import type { ReviewStatus } from "@/shared/schemas/reviews";

// Ports of the reviews module (ADR 0036). Products, purchases, account names and the guards
// belong to other modules; only the repository touches `product_reviews`.

export interface ReviewRecord {
  readonly id: string;
  readonly productId: string;
  readonly customerId: string;
  readonly rating: number;
  readonly comment: string | null;
  readonly authorName: string;
  readonly verifiedBuyer: boolean;
  readonly status: ReviewStatus;
  readonly authorBanned: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewReview {
  readonly id: string;
  readonly productId: string;
  readonly customerId: string;
  readonly rating: number;
  readonly comment: string | null;
  readonly authorName: string;
  readonly verifiedBuyer: boolean;
  readonly now: Date;
}

export interface ReviewRepository {
  /**
   * Writes the customer's review of a product: a new one (visible), or their earlier one replaced
   * (an edit keeps the owner's hide). Returns the stored review and whether it was new.
   */
  upsert(tx: Tx, review: NewReview): Promise<{ readonly review: ReviewRecord; readonly created: boolean }>;
  findMine(db: DbOrTx, productId: string, customerId: string): Promise<ReviewRecord | null>;
  /** Shown reviews (visible, author not banned), newest first. */
  listPublic(db: DbOrTx, productId: string, limit: number): Promise<readonly ReviewRecord[]>;
  /** How many shown reviews have each rating: `counts[r]` for r = 1..5. */
  ratingCounts(db: DbOrTx, productId: string): Promise<ReadonlyMap<number, number>>;
  /** Admin → Reviews, newest first. */
  search(db: DbOrTx, filter: { readonly status: ReviewStatus | null; readonly rating: number | null; readonly cursor: Cursor | null; readonly limit: number }): Promise<readonly ReviewRecord[]>;
  /** @returns the review's product, or null when there is no such review. */
  setStatus(tx: Tx, id: string, status: ReviewStatus, now: Date): Promise<{ readonly productId: string } | null>;
  /** Hides (or shows again) every review by one customer; returns their products. */
  setAuthorBanned(tx: Tx, customerId: string, banned: boolean): Promise<readonly string[]>;
  /** Deletes every review by one customer (account erasure); returns their products. */
  deleteForCustomer(tx: Tx, customerId: string): Promise<readonly string[]>;
  listForCustomer(db: DbOrTx, customerId: string): Promise<readonly ReviewRecord[]>;
}

export interface ReviewProduct {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  /** On sale now (status active). Only those take new reviews. */
  readonly active: boolean;
}

/** Product names and slugs. Implemented by the catalog module. */
export interface ReviewProducts {
  findForReviews(db: DbOrTx, productIds: readonly string[]): Promise<readonly ReviewProduct[]>;
}

/** Whether a customer bought a product. Implemented by the orders module. */
export interface ReviewPurchases {
  /** True when one of the customer's paid orders, not cancelled, has this product. */
  hasPaidOrderWith(db: DbOrTx, customerId: string, productId: string): Promise<boolean>;
}

/** The account's name. Implemented by the customers module. */
export interface ReviewAuthors {
  contact(db: DbOrTx, customerId: string): Promise<{ readonly fullName: string } | null>;
}

/** The customer guard (customers module). */
export interface ReviewCustomerGuard {
  requireVerifiedCustomer(rc: RequestContext): { readonly id: string };
}

/** The staff guard (auth module). */
export interface ReviewStaffGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<unknown>;
}
