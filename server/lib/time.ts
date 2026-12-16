import "server-only";

/** Business time zone. Storage is UTC; Colombo is for business dates and display only. */
export const BUSINESS_TIME_ZONE = "Asia/Colombo";

const isoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar date (YYYY-MM-DD) in Colombo at the given instant. */
export function toColomboDate(instant: Date): string {
  return isoDateFormatter.format(instant);
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Adds whole days to a YYYY-MM-DD date. */
export function addDaysToIsoDate(value: string, days: number): string {
  const parsed = new Date(`${value}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** Colombo is UTC+05:30 all year (no daylight saving since 2006). */
export const COLOMBO_OFFSET_MS = 330 * MINUTE_MS;

/** The UTC instant at which a Colombo calendar date (YYYY-MM-DD) begins. */
export function colomboDayStart(isoDate: string): Date {
  return new Date(new Date(`${isoDate}T00:00:00Z`).getTime() - COLOMBO_OFFSET_MS);
}

/** Whole days from one YYYY-MM-DD date to another (negative when `to` is earlier). */
export function daysBetweenIsoDates(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}
