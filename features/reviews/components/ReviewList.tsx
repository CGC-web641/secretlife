import type { ProductReviewsDto } from "@/shared/schemas/reviews";
import { reviewDate, starsLabel } from "../labels";
import { Stars } from "./Stars";

/** The average, the star counts and the newest reviews. */
export function ReviewSummary({ data }: { readonly data: ProductReviewsDto }) {
  if (data.count === 0 || data.average === null) {
    return <p className="text-sm text-stone">No reviews yet. Be the first to say what you think.</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-8">
      <div>
        <p className="font-serif text-5xl leading-none text-ink">{data.average.toFixed(1)}</p>
        <div className="mt-2"><Stars rating={data.average} size={18} /></div>
        <p className="mt-1 text-xs text-stone"><span className="sr-only">Rated {data.average.toFixed(1)} out of 5, </span>{data.count} review{data.count === 1 ? "" : "s"}</p>
      </div>
      <ul className="min-w-56 flex-1 space-y-1.5" aria-label="Reviews by stars">
        {data.distribution.map((n, i) => {
          const stars = 5 - i;
          return (
            <li key={stars} className="flex items-center gap-3 text-xs text-stone">
              <span className="w-14 shrink-0">{starsLabel(stars)}</span>
              <span className="h-2 flex-1 overflow-hidden bg-sand" aria-hidden>
                <span className="block h-full bg-burgundy" style={{ width: `${(n / data.count) * 100}%` }} />
              </span>
              <span className="w-6 shrink-0 text-right tabular-nums">{n}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ReviewList({ reviews }: { readonly reviews: ProductReviewsDto["reviews"] }) {
  if (reviews.length === 0) return null;
  return (
    <ol className="divide-y border-y" aria-label="Customer reviews">
      {reviews.map((r) => (
        <li key={r.id} className="py-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Stars rating={r.rating} />
            <span className="sr-only">{starsLabel(r.rating)} out of 5.</span>
            <span className="text-sm font-medium text-ink">{r.authorName}</span>
            {r.verifiedBuyer && <span className="border border-burgundy/40 px-2 py-0.5 text-[11px] uppercase tracking-[0.12em] text-burgundy">Verified buyer</span>}
            <time dateTime={r.date} className="text-xs text-stone">{reviewDate(r.date)}</time>
          </div>
          {r.comment && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{r.comment}</p>}
        </li>
      ))}
    </ol>
  );
}
