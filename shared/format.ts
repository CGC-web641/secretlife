// Client-safe formatting helpers. No server imports here.

const rupeeFormatter = new Intl.NumberFormat("en-LK", { maximumFractionDigits: 0 });

/**
 * Formats integer cents (LKR) as e.g. "Rs 4,190.00", matching the storefront's style.
 * Works on integers only, so no floating-point rounding is involved.
 */
export function formatLkr(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError("formatLkr expects integer cents");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const rupees = rupeeFormatter.format(Math.trunc(abs / 100));
  const remainder = String(abs % 100).padStart(2, "0");
  return `${sign}Rs ${rupees}.${remainder}`;
}
