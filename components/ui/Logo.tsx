import Link from "next/link";

/**
 * The wordmark in "gallery caps": SECRET light, LIFE semibold, widely spaced Montserrat.
 * Decorative; callers label it. The negative margin drops the last letter's spacing, so it centres.
 */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`-mr-[0.34em] inline-block whitespace-nowrap font-sans font-light uppercase leading-none tracking-[0.34em] ${className}`}>
      Secret <span className="font-semibold">Life</span>
    </span>
  );
}

/** The site logo: the wordmark linking home. `light` is for dark backgrounds; `tagline` adds the line under it from 768 px up. */
export function Logo({ light = false, tagline = false, className = "" }: { light?: boolean; tagline?: boolean; className?: string }) {
  const rule = <span className="h-px w-[22px] bg-brass" />;
  return (
    <Link href="/" className={`inline-flex min-h-10 flex-col items-center justify-center gap-2 ${light ? "text-ivory" : "text-ink"} ${className}`}>
      <span className="sr-only">Secret Life home</span>
      <Wordmark className="text-[15px] sm:text-xl md:text-[26px] lg:text-[30px]" />
      {tagline && (
        <span aria-hidden className="hidden items-center gap-2.5 text-[9px] font-medium uppercase tracking-[0.42em] text-stone md:flex">
          {rule}<span className="-mr-[0.42em] pr-[0.42em]">The place of secret hearts</span>{rule}
        </span>
      )}
    </Link>
  );
}
