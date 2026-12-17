import "server-only";

// Text and URL helpers for search metadata (prompt 14). Pure; no framework imports.

/** Collapses runs of whitespace (admin copy may contain line breaks) and trims. */
export function squish(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Shortens `text` to at most `max` characters, cutting at the last word boundary and adding "…".
 * A single word longer than half the limit is cut mid-word rather than leaving almost nothing.
 */
export function truncateWords(text: string, max: number): string {
  const clean = squish(text);
  if (clean.length <= max) return clean;
  const room = clean.slice(0, max - 1);
  const space = room.lastIndexOf(" ");
  const cut = space >= max / 2 ? room.slice(0, space) : room;
  return `${cut.replace(/[\s,.;:!?\-–—]+$/u, "")}…`;
}

/**
 * The canonical form of a site path: leading slash, no query string or fragment, no trailing
 * slash (except the home page), no repeated slashes.
 */
export function cleanPath(path: string): string {
  const bare = path.split(/[?#]/u, 1)[0] ?? "";
  const collapsed = `/${bare}`.replace(/\/{2,}/gu, "/");
  return collapsed.length > 1 ? collapsed.replace(/\/+$/u, "") : "/";
}

/** An absolute URL on the canonical origin (`https://www.secretlife.lk`) for a path or a relative asset. */
export function absoluteUrl(origin: string, pathOrUrl: string): string {
  if (/^https?:\/\//iu.test(pathOrUrl)) return pathOrUrl;
  return `${origin.replace(/\/+$/u, "")}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

/** Integer cents as the decimal rupee amount schema.org and merchant feeds expect ("3490.00"). */
export function centsToDecimal(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError("Expected integer cents");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
