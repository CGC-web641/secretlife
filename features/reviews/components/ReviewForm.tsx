"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ActionResult } from "@/shared/action-result";
import { REVIEW_COMMENT_MAX, type MyReviewDto, type ReviewDto, type ReviewProductInput, type SaveReviewInput } from "@/shared/schemas/reviews";
import { RATING_WORDS, starsLabel } from "../labels";
import { StarIcon } from "./Stars";

export interface ReviewFormActions {
  loadMine(input: ReviewProductInput): Promise<ActionResult<MyReviewDto>>;
  save(input: SaveReviewInput): Promise<ActionResult<ReviewDto>>;
}

type Notice = { readonly text: string; readonly error: boolean } | null;
type Mine = MyReviewDto | "loading" | "failed";

/** Stars from 1 to 5: radio buttons, so arrow keys and screen readers work as usual. */
function StarPicker({ value, onChange }: { readonly value: number; readonly onChange: (n: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <fieldset>
      <legend className="text-xs uppercase tracking-[0.2em] text-ink">Your rating</legend>
      <div className="mt-2 flex items-center gap-3">
        <div className="flex" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer p-1 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink" onMouseEnter={() => setHover(n)}>
              <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
              <StarIcon size={30} filled={n <= shown} />
              <span className="sr-only">{starsLabel(n)}, {RATING_WORDS[n - 1]}</span>
            </label>
          ))}
        </div>
        <span className="text-sm text-stone" aria-hidden>{shown > 0 ? RATING_WORDS[shown - 1] : "Tap a star"}</span>
      </div>
    </fieldset>
  );
}

/** Who may write: signed out → sign in; unverified → verify; otherwise the form. */
function Gate({ mine, slug }: { readonly mine: Mine; readonly slug: string }) {
  if (mine === "loading") return <p className="text-sm text-stone">Loading…</p>;
  if (mine === "failed") return <p className="text-sm text-stone">Reviews can&apos;t be written right now. Please try again later.</p>;
  if (!mine.signedIn) {
    const href = `/login?returnTo=${encodeURIComponent(`/products/${slug}`)}`;
    return <p className="text-sm text-stone"><Link href={href} className="text-ink underline underline-offset-4">Sign in</Link> to rate this product. It only takes a tap.</p>;
  }
  return <p className="text-sm text-stone">Please <Link href="/account" className="text-ink underline underline-offset-4">verify your email address</Link> to write a review.</p>;
}

/** The customer's own review of a product: pick stars, add words if you like, save. */
export function ReviewForm({ productId, slug, actions }: { readonly productId: string; readonly slug: string; readonly actions: ReviewFormActions }) {
  const router = useRouter();
  const [mine, setMine] = useState<Mine>("loading");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    let live = true;
    void actions.loadMine({ productId }).then((result) => {
      if (!live) return;
      if (!result.ok) return setMine("failed");
      setMine(result.data);
      if (result.data.signedIn && result.data.review) {
        setRating(result.data.review.rating);
        setComment(result.data.review.comment ?? "");
      }
    });
    return () => { live = false; };
  }, [actions, productId]);

  if (mine === "loading" || mine === "failed" || !mine.signedIn || !mine.verified) return <Gate mine={mine} slug={slug} />;
  const existing = mine.review;

  const submit = async (): Promise<void> => {
    if (rating === 0) return setNotice({ text: "Choose from 1 to 5 stars.", error: true });
    setBusy(true);
    const result = await actions.save({ productId, rating, ...(comment.trim() ? { comment } : {}) });
    setBusy(false);
    if (!result.ok) return setNotice({ text: result.error.message, error: true });
    setMine({ ...mine, review: { rating: result.data.rating, comment: result.data.comment, status: existing?.status ?? "visible" } });
    setNotice({ text: existing ? "Your review was updated. Thank you!" : "Thank you! Your review is on the page.", error: false });
    router.refresh();
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-4" aria-label="Write a review">
      <h3 className="h-display text-2xl text-ink">{existing ? "Your review" : "Write a review"}</h3>
      {existing?.status === "hidden" && <p className="text-sm text-burgundy">The shop has hidden your review. Message us on WhatsApp if you think that&apos;s a mistake.</p>}
      <StarPicker value={rating} onChange={setRating} />
      <div>
        <label htmlFor="review-comment" className="text-xs uppercase tracking-[0.2em] text-ink">Tell us more <span className="normal-case tracking-normal text-stone">(optional)</span></label>
        <textarea id="review-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={REVIEW_COMMENT_MAX} rows={4}
          className="input mt-2" aria-describedby="review-comment-count" />
        <p id="review-comment-count" className="text-right text-xs text-stone">{comment.length}/{REVIEW_COMMENT_MAX}</p>
      </div>
      <button type="submit" disabled={busy} className="btn-primary">{busy ? "Saving…" : existing ? "Update review" : "Post review"}</button>
      <p role={notice?.error ? "alert" : "status"} className={`text-sm ${notice?.error ? "text-burgundy" : "text-ink"}`}>{notice?.text ?? null}</p>
    </form>
  );
}
