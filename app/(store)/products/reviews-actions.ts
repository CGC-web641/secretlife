"use server";
import { performCustomerAction } from "@/server/http/next-customer";
import type { ActionResult } from "@/shared/action-result";
import { ReviewProductInput, SaveReviewInput, type MyReviewDto, type ReviewDto } from "@/shared/schemas/reviews";

// Product reviews (ADR 0036). Reading your own review is public (signed out answers
// `signedIn: false`); writing one needs a customer session, and the service requires a verified
// email. The service purges the product's cached reviews after its transaction.

/** The signed-in customer's review of this product, for the form. */
export async function loadMyReviewAction(input: unknown): Promise<ActionResult<MyReviewDto>> {
  return performCustomerAction({
    // @public: answers signedIn false when signed out; otherwise only the session customer's own review
    name: "reviews.mine", schema: ReviewProductInput, auth: "public",
    handler: ({ container, rc }, data) => container.reviews.product.mine(rc, data),
  }, input);
}

/** Saves the customer's stars (and optional words); a second review replaces the first. */
export async function saveReviewAction(input: unknown): Promise<ActionResult<ReviewDto>> {
  return performCustomerAction({
    name: "reviews.save", edge: "write", notifies: true, schema: SaveReviewInput, auth: "customer",
    handler: ({ container, rc }, data) => container.reviews.product.save(rc, data),
  }, input);
}
