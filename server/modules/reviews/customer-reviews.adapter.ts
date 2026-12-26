import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { CustomerReviews } from "@/server/modules/customers";
import type { ReviewRepository } from "./ports";

/**
 * What the customers module needs (its `CustomerReviews` port): a ban hides the customer's reviews
 * and an unban shows them again; erasure deletes them; the data export lists them. The callers'
 * actions purge the `reviews` cache tag after their transaction.
 */
export class CustomerReviewsAdapter implements CustomerReviews {
  constructor(private readonly reviews: ReviewRepository) {}

  async setAuthorBanned(tx: Tx, customerId: CustomerId, banned: boolean): Promise<void> {
    await this.reviews.setAuthorBanned(tx, customerId, banned);
  }

  async eraseForCustomer(tx: Tx, customerId: CustomerId): Promise<void> {
    await this.reviews.deleteForCustomer(tx, customerId);
  }

  async exportForCustomer(db: DbOrTx, customerId: CustomerId): Promise<readonly Record<string, unknown>[]> {
    return (await this.reviews.listForCustomer(db, customerId)).map((r) => ({
      productId: r.productId, rating: r.rating, comment: r.comment, shownAs: r.authorName, status: r.status,
      createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
    }));
  }
}
