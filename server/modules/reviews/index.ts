import "server-only";
import type { CacheInvalidator } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { AdminReviewService } from "./admin-review.service";
import { CustomerReviewsAdapter } from "./customer-reviews.adapter";
import { DrizzleReviewRepository } from "./infra/drizzle-review.repository";
import { ProductReviewService } from "./product-review.service";
import type { ReviewAuthors, ReviewCustomerGuard, ReviewProducts, ReviewPurchases, ReviewStaffGuard } from "./ports";

// Public surface of the reviews module (ADR 0036): star ratings on product pages.
// Outbox message: review.posted {reviewId, rating} → the owner's email.
export { AdminReviewService } from "./admin-review.service";
export { ProductReviewService, REVIEWS_SHOWN } from "./product-review.service";
export { reviewerName } from "./domain/author-name";
export type { ReviewAuthors, ReviewProduct, ReviewProducts, ReviewPurchases } from "./ports";

export interface ReviewsServices {
  /** The product page: read, and write your own. */
  readonly product: ProductReviewService;
  /** Admin → Reviews (owner only). */
  readonly admin: AdminReviewService;
  /** Implements the customers module's `CustomerReviews` port. */
  readonly forCustomers: CustomerReviewsAdapter;
}

export interface ReviewsModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly cache: CacheInvalidator;
  /** From the customers module. */
  readonly guard: ReviewCustomerGuard;
  readonly authors: ReviewAuthors;
  /** From the auth module. */
  readonly staff: ReviewStaffGuard;
  /** From the catalog and orders modules. */
  readonly products: ReviewProducts;
  readonly purchases: ReviewPurchases;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createReviewsModule(deps: ReviewsModuleDeps): ReviewsServices {
  const reviews = new DrizzleReviewRepository();
  const base = extendDeps(deps, { reviews });
  return { product: new ProductReviewService(base), admin: new AdminReviewService(base), forCustomers: new CustomerReviewsAdapter(reviews) };
}
