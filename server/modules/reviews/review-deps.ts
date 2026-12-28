import "server-only";
import type { CacheInvalidator } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { productReviewsTag, type ReviewDto } from "@/shared/schemas/reviews";
import type { ReviewRecord, ReviewRepository } from "./ports";

export interface ReviewBaseDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly cache: CacheInvalidator;
  readonly reviews: ReviewRepository;
}

export const toReviewDto = (r: ReviewRecord): ReviewDto => ({
  id: r.id, rating: r.rating, comment: r.comment, authorName: r.authorName, verifiedBuyer: r.verifiedBuyer, date: r.updatedAt.toISOString(),
});

/** Purges the cached reviews of these products (after the transaction committed). */
export function purgeReviews(cache: CacheInvalidator, productIds: readonly string[]): void {
  if (productIds.length > 0) cache.invalidate({ tags: [...new Set(productIds)].map(productReviewsTag), paths: [] });
}
