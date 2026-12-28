import { z } from "zod";

// Product reviews (ADR 0036): star ratings with an optional comment. Client-safe.

export const REVIEW_STATUSES = ["visible", "hidden"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const REVIEW_COMMENT_MAX = 1000;

const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const PICK_STARS = "Choose from 1 to 5 stars.";

/** A customer's review of one product; a second one replaces the first. */
export const SaveReviewInput = z.strictObject({
  productId: z.uuid(),
  rating: z.coerce.number({ error: PICK_STARS }).int(PICK_STARS).min(1, PICK_STARS).max(5, PICK_STARS),
  comment: optional(z.string().trim().max(REVIEW_COMMENT_MAX, `Keep your review under ${REVIEW_COMMENT_MAX} characters.`)),
});
export type SaveReviewInput = z.input<typeof SaveReviewInput>;

export const ReviewProductInput = z.strictObject({ productId: z.uuid() });
export type ReviewProductInput = z.input<typeof ReviewProductInput>;

export const AdminReviewSearchInput = z.strictObject({
  status: optional(z.enum(REVIEW_STATUSES)),
  rating: optional(z.coerce.number().int().min(1).max(5)),
  cursor: optional(z.string().max(200)),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminReviewSearchInput = z.input<typeof AdminReviewSearchInput>;

export const SetReviewHiddenInput = z.strictObject({ reviewId: z.uuid(), hidden: z.boolean() });
export type SetReviewHiddenInput = z.input<typeof SetReviewHiddenInput>;

/** One review as the shop shows it. No customer id or email. */
export interface ReviewDto {
  readonly id: string;
  readonly rating: number;
  readonly comment: string | null;
  readonly authorName: string;
  readonly verifiedBuyer: boolean;
  /** ISO time of the newest edit. */
  readonly date: string;
}

/** The product page's reviews: the average, how many of each star, and the newest reviews. */
export interface ProductReviewsDto {
  readonly count: number;
  /** One decimal place, or null with no reviews. */
  readonly average: number | null;
  /** Reviews with 5, 4, 3, 2 and 1 stars, in that order. */
  readonly distribution: readonly [number, number, number, number, number];
  readonly reviews: readonly ReviewDto[];
}

/** The signed-in customer's own review of a product, for the form. */
export type MyReviewDto =
  | { readonly signedIn: false }
  | { readonly signedIn: true; readonly verified: boolean; readonly review: { readonly rating: number; readonly comment: string | null; readonly status: ReviewStatus } | null };

export interface AdminReviewDto extends ReviewDto {
  readonly status: ReviewStatus;
  readonly authorBanned: boolean;
  readonly customerId: string;
  readonly product: { readonly name: string; readonly slug: string };
}

export interface AdminReviewPageDto {
  readonly items: readonly AdminReviewDto[];
  readonly nextCursor: string | null;
}

/** Cache tags for a product's reviews (the product page reads them through `unstable_cache`). */
export const REVIEWS_TAG = "reviews";
export const productReviewsTag = (productId: string): string => `reviews:${productId}`;
