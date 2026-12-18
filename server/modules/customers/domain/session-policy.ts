import "server-only";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Customer session lifetimes (prompt 03B): 14 days idle, 30 days absolute. */
export const CUSTOMER_SESSION_IDLE_MS = 14 * DAY;
export const CUSTOMER_SESSION_ABSOLUTE_MS = 30 * DAY;
/** `last_seen_at` is written at most this often. */
export const CUSTOMER_SESSION_TOUCH_INTERVAL_MS = 5 * MINUTE;

export interface CustomerSessionTimes {
  readonly lastSeenAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
}

export function isCustomerSessionLive(session: CustomerSessionTimes, now: Date): boolean {
  if (session.revokedAt !== null) return false;
  if (now.getTime() >= session.expiresAt.getTime()) return false;
  return now.getTime() - session.lastSeenAt.getTime() < CUSTOMER_SESSION_IDLE_MS;
}

export function customerSessionNeedsTouch(session: CustomerSessionTimes, now: Date): boolean {
  return now.getTime() - session.lastSeenAt.getTime() >= CUSTOMER_SESSION_TOUCH_INTERVAL_MS;
}

export function customerSessionExpiry(now: Date): Date {
  return new Date(now.getTime() + CUSTOMER_SESSION_ABSOLUTE_MS);
}
