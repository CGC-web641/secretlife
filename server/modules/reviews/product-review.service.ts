import "server-only";
import type { RequestContext } from "@/server/domain/request-context";
import { NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { ReviewProductInput, SaveReviewInput, type MyReviewDto, type ProductReviewsDto, type ReviewDto } from "@/shared/schemas/reviews";
import { reviewerName } from "./domain/author-name";
import { summarise } from "./domain/summary";
import type { ReviewAuthors, ReviewCustomerGuard, ReviewProducts, ReviewPurchases } from "./ports";
import { purgeReviews, toReviewDto, type ReviewBaseDeps } from "./review-deps";

/** Reviews a product page lists, newest first. */
export const REVIEWS_SHOWN = 20;

export interface ProductReviewDeps extends ReviewBaseDeps {
  readonly guard: ReviewCustomerGuard;
  readonly products: ReviewProducts;
  readonly purchases: ReviewPurchases;
  readonly authors: ReviewAuthors;
}

/**
 * Star ratings on the product page (ADR 0036). Anyone reads them; any signed-in customer with a
 * verified email writes one per product (a second replaces the first). Shown at once; the owner
 * can hide a review from Admin → Reviews and gets an email about each new one.
 */
export class ProductReviewService {
  constructor(private readonly d: ProductReviewDeps) {}

  /** The shown reviews of a product with their average and star counts. Public. @throws ValidationError. */
  async forProduct(raw: unknown): Promise<ProductReviewsDto> {
    const { productId } = parseInput(ReviewProductInput, raw);
    const [counts, reviews] = await Promise.all([
      this.d.reviews.ratingCounts(this.d.db, productId),
      this.d.reviews.listPublic(this.d.db, productId, REVIEWS_SHOWN),
    ]);
    return { ...summarise(counts), reviews: reviews.map(toReviewDto) };
  }

  /** The signed-in customer's own review of a product, for the form; `signedIn: false` otherwise. */
  async mine(rc: RequestContext, raw: unknown): Promise<MyReviewDto> {
    const { productId } = parseInput(ReviewProductInput, raw);
    if (rc.actor.type !== "customer") return { signedIn: false };
    const review = await this.d.reviews.findMine(this.d.db, productId, rc.actor.id);
    return { signedIn: true, verified: rc.actor.verified, review: review && { rating: review.rating, comment: review.comment, status: review.status } };
  }

  /**
   * Writes the customer's review of an active product. Verified customers only.
   * @throws UnauthorizedError, ForbiddenError (email not verified), ValidationError, NotFoundError.
   */
  async save(rc: RequestContext, raw: unknown): Promise<ReviewDto> {
    const customer = this.d.guard.requireVerifiedCustomer(rc);
    const input = parseInput(SaveReviewInput, raw);
    const [product] = await this.d.products.findForReviews(this.d.db, [input.productId]);
    if (!product?.active) throw new NotFoundError("That product isn't available to review.");
    const [author, verifiedBuyer] = await Promise.all([
      this.d.authors.contact(this.d.db, customer.id),
      this.d.purchases.hasPaidOrderWith(this.d.db, customer.id, product.id),
    ]);
    if (!author) throw new UnauthorizedError("Please log in to continue.");
    const saved = await this.d.tx.run(async (tx) => {
      const { review, created } = await this.d.reviews.upsert(tx, {
        id: this.d.random.uuid(), productId: product.id, customerId: customer.id, rating: input.rating, comment: input.comment ?? null,
        authorName: reviewerName(author.fullName), verifiedBuyer, now: this.d.clock.now(),
      });
      await this.d.audit.record(tx, rc, { action: created ? "review.created" : "review.updated", entityType: "review", entityId: review.id, details: { productId: product.id, rating: review.rating } });
      if (created) {
        await this.d.outbox.enqueue(tx, { type: "review.posted", payload: { reviewId: review.id, rating: review.rating }, dedupeKey: `review.posted:${review.id}` });
      }
      return review;
    });
    purgeReviews(this.d.cache, [product.id]);
    return toReviewDto(saved);
  }
}
