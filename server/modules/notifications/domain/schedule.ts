import "server-only";
// When an outbox message is (re)tried. Pure functions over UTC dates.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Waits after the 1st…5th failed attempt. The 6th failure makes the message dead. */
export const BACKOFF_MS: readonly number[] = [1 * MINUTE, 5 * MINUTE, 30 * MINUTE, 2 * HOUR, 12 * HOUR];
export const MAX_ATTEMPTS = BACKOFF_MS.length + 1;

/** While a processor is sending a claimed row, nobody else takes it; after this it may be reclaimed. */
export const PROCESSING_LEASE_MS = 5 * MINUTE;

export type FailureOutcome = { readonly status: "pending"; readonly nextAttemptAt: Date } | { readonly status: "dead" };

/** What happens after a failed attempt, given the attempt count including this one. */
export function afterFailure(attempts: number, now: Date): FailureOutcome {
  const wait = BACKOFF_MS[attempts - 1];
  if (attempts >= MAX_ATTEMPTS || wait === undefined) return { status: "dead" };
  return { status: "pending", nextAttemptAt: new Date(now.getTime() + wait) };
}

/** Sri Lanka keeps UTC+05:30 all year (no daylight saving), so a fixed offset is exact. */
const COLOMBO_OFFSET_MS = (5 * 60 + 30) * MINUTE;
export const QUIET_START_HOUR = 22;
export const QUIET_END_HOUR = 7;

/**
 * The end of quiet hours (07:00 Asia/Colombo) when `at` falls between 22:00 and 07:00 Colombo
 * time, otherwise null. 22:00 is quiet; 07:00 is not.
 */
export function quietHoursEnd(at: Date): Date | null {
  const local = new Date(at.getTime() + COLOMBO_OFFSET_MS);
  const hour = local.getUTCHours();
  if (hour >= QUIET_END_HOUR && hour < QUIET_START_HOUR) return null;
  const end = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), QUIET_END_HOUR));
  if (hour >= QUIET_START_HOUR) end.setUTCDate(end.getUTCDate() + 1);
  return new Date(end.getTime() - COLOMBO_OFFSET_MS);
}
