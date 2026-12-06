import Link from "next/link";

/** Recreates the Secret Life lockup (black "SECRET" block + outlined "LIFE") so it stays crisp at any size. */
export function Logo({ light = false, className = "" }: { light?: boolean; className?: string }) {
  const fg = light ? "text-white border-white" : "text-ink border-ink";
  return (
    <Link href="/" className={`group inline-flex flex-col items-center ${className}`}>
      <span className="sr-only">Secret Life — home</span>
      <span aria-hidden className="relative flex items-stretch font-deco text-[26px] md:text-[30px] leading-none">
        <span className="absolute -top-2.5 left-[38%] flex gap-0.5" aria-hidden>
          <Heart className="h-2.5 w-2.5" /><Heart className="h-3 w-3 -mt-1" />
        </span>
        <span className={`px-3 py-1.5 rounded-l-md border ${light ? "bg-white text-ink border-white" : "bg-ink text-white border-ink"}`}>
          SE<span className="text-blush">C</span>RET
        </span>
        <span className={`px-3 py-1.5 rounded-r-md border border-l-0 ${fg}`}>LIFE</span>
      </span>
      <span aria-hidden className={`mt-1.5 text-[8px] md:text-[9px] tracking-[0.35em] ${light ? "text-white/80" : "text-neutral-600"}`}>
        THE PLACE OF SECRET HEARTS
      </span>
    </Link>
  );
}

export function Heart({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`fill-blush ${className}`} aria-hidden>
      <path d="M12 21s-7.5-4.6-10-9.3C.4 8.3 2.4 4 6.4 4c2.2 0 3.6 1.3 4.6 2.7C12 5.3 13.4 4 15.6 4c4 0 6 4.3 4.4 7.7C19.5 16.4 12 21 12 21z" />
    </svg>
  );
}
