import type { ProductReviewsDto } from "@/shared/schemas/reviews";
import { ReviewForm, type ReviewFormActions } from "./ReviewForm";
import { ReviewList, ReviewSummary } from "./ReviewList";

/** The product page's reviews section: summary, newest reviews and the customer's own form. */
export function ProductReviews({ productId, slug, data, actions }: { readonly productId: string; readonly slug: string; readonly data: ProductReviewsDto; readonly actions: ReviewFormActions }) {
  return (
    <section id="reviews" aria-labelledby="reviews-title" className="mx-auto max-w-7xl scroll-mt-36 px-5 pb-16 pt-12 md:px-10 md:pb-24">
      <p className="eyebrow mb-3.5">What customers say</p>
      <h2 id="reviews-title" className="h-display text-3xl text-ink md:text-4xl">Reviews</h2>
      <div className="mt-8 grid gap-12 md:grid-cols-[1fr_minmax(0,24rem)] md:gap-16">
        <div className="space-y-8">
          <ReviewSummary data={data} />
          <ReviewList reviews={data.reviews} />
        </div>
        <div className="md:border-l md:pl-10"><ReviewForm productId={productId} slug={slug} actions={actions} /></div>
      </div>
    </section>
  );
}
