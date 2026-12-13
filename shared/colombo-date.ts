// Business dates in Sri Lanka time (Asia/Colombo, UTC+05:30, no daylight saving). Client-safe.

const COLOMBO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" });

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The calendar date in Colombo at `instant`, as YYYY-MM-DD. */
export function colomboDate(instant: Date): string {
  return COLOMBO_DATE.format(instant);
}

/** `isoDate` plus `days` calendar days, as YYYY-MM-DD. */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** True for a real calendar date written as YYYY-MM-DD (2026-02-30 is false). */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
