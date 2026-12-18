import "server-only";

/** What the board's search box matches: order number, name and city as text, and the phone by digits. */
export interface OrderSearch {
  /** For number, name and city (case-insensitive substring). */
  readonly text: string;
  /**
   * Phone digits in the stored `+947XXXXXXXX` form without the country prefix, so "077 123 4567",
   * "0771234567" and "+94 77 123 4567" all match. Null when the query has fewer than 3 digits.
   */
  readonly phoneDigits: string | null;
}

export function parseOrderSearch(q: string | undefined): OrderSearch | null {
  const text = q?.trim() ?? "";
  if (text === "") return null;
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("94")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return { text, phoneDigits: digits.length >= 3 ? digits : null };
}

/** Escapes LIKE wildcards so a search for "50%" matches the text "50%". */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
