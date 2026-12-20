"use client";
import { useState } from "react";
import type { CustomerReview } from "@/shared/schemas/settings";

/** What customers said, one at a time on ink. It never moves by itself; the dots change the comment. */
export function CustomerReviews({ reviews }: { reviews: readonly CustomerReview[] }) {
  const [current, setCurrent] = useState(0);
  if (reviews.length === 0) return null;
  return (
    <section aria-labelledby="reviews" className="bg-ink px-5 py-16 text-center text-ivory md:py-24">
      <p className="mx-auto max-w-[560px] text-[11px] uppercase leading-relaxed tracking-[0.18em] md:text-xs">Every frame holds someone&apos;s favourite moment. Here&apos;s what our customers have to say.</p>
      <h2 id="reviews" className="h-display mt-5 text-4xl md:text-5xl">Loved by our customers</h2>
      {/* Every comment shares one grid cell, so the section keeps the tallest one's height. */}
      <div aria-live="polite" className="mx-auto mt-9 grid max-w-[620px] md:mt-12">
        {reviews.map(({ quote, name }, i) => (
          <figure key={`${i}-${name}`} className={`col-start-1 row-start-1 min-w-0 ${i === current ? "" : "invisible"}`}>
            <blockquote className="whitespace-pre-line break-words text-base leading-[1.75] md:text-lg">“{quote}”</blockquote>
            <figcaption className="mt-5 break-words text-base">— {name}</figcaption>
          </figure>
        ))}
      </div>
      {reviews.length > 1 && (
        <div className="mt-8 flex flex-wrap justify-center">
          {reviews.map(({ name }, i) => (
            <button key={`${i}-${name}`} type="button" onClick={() => setCurrent(i)} aria-label={`Show comment ${i + 1} of ${reviews.length}`} aria-current={i === current ? "true" : undefined} className="group grid h-7 w-7 place-items-center">
              <span className={`h-2 w-2 rounded-full ${i === current ? "bg-ivory" : "bg-stone group-hover:bg-line"}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
