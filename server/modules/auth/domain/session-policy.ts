import "server-only";

const MINUTE = 60_000;

/** Staff session lifetimes (prompt 03, ASVS 3.3). */
export const SESSION_IDLE_MS = 30 * MINUTE;
export const SESSION_ABSOLUTE_MS = 8 * 60 * MINUTE;
/** A password-only session (MFA still to do) is short-lived. */
export const PARTIAL_SESSION_ABSOLUTE_MS = 15 * MINUTE;
/** `last_seen_at` is written at most this often. */
export const SESSION_TOUCH_INTERVAL_MS = MINUTE;

export interface SessionTimes {
  readonly lastSeenAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
}

export function isSessionLive(session: SessionTimes, now: Date): boolean {
  if (session.revokedAt !== null) return false;
  if (now.getTime() >= session.expiresAt.getTime()) return false;
  return now.getTime() - session.lastSeenAt.getTime() < SESSION_IDLE_MS;
}

export function needsTouch(session: SessionTimes, now: Date): boolean {
  return now.getTime() - session.lastSeenAt.getTime() >= SESSION_TOUCH_INTERVAL_MS;
}

export function sessionExpiry(now: Date, mfaVerified: boolean): Date {
  return new Date(now.getTime() + (mfaVerified ? SESSION_ABSOLUTE_MS : PARTIAL_SESSION_ABSOLUTE_MS));
}
