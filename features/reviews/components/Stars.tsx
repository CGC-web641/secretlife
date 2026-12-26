// Star graphics. Decorative: every use also says the rating in words for screen readers.

const STAR = "M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9z";

export function StarIcon({ size, filled }: { size: number; filled: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden focusable="false" className="shrink-0">
      <path d={STAR} className={filled ? "fill-burgundy stroke-burgundy" : "fill-transparent stroke-stone"} strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

/** Five stars, filled to the rating (fractions fill part of a star). */
export function Stars({ rating, size = 16 }: { readonly rating: number; readonly size?: number }) {
  const row = (filled: boolean) => [1, 2, 3, 4, 5].map((n) => <StarIcon key={n} size={size} filled={filled} />);
  return (
    <span className="relative inline-flex" aria-hidden>
      <span className="flex gap-0.5">{row(false)}</span>
      <span className="absolute inset-y-0 left-0 flex gap-0.5 overflow-hidden" style={{ width: `${Math.max(0, Math.min(5, rating)) * 20}%` }}>{row(true)}</span>
    </span>
  );
}
