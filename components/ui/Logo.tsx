import Link from "next/link";

/** The "SecretLife" wordmark in Montserrat: "Secret" at regular weight, "Life" in bold. Decorative; callers label it. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`inline-flex items-baseline font-sans leading-none tracking-tight ${className}`}>
      <span className="font-normal">Secret</span>
      <span className="font-bold">Life</span>
    </span>
  );
}

/** The site logo: the wordmark linking home. `light` is for dark backgrounds (the transparent header over the hero). */
export function Logo({ light = false, className = "" }: { light?: boolean; className?: string }) {
  return (
    <Link href="/" className={`inline-flex items-center ${light ? "text-white" : "text-ink"} ${className}`}>
      <span className="sr-only">Secret Life home</span>
      <Wordmark className="text-[26px] md:text-[30px]" />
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
