import "server-only";

/**
 * The customer session cookie (prompt 03B), separate from the staff cookie (`__Host-sl_session`).
 * SameSite=Lax, not Strict, so coming back from PayHere or opening an email link keeps the
 * customer signed in; every state-changing request is still protected by the origin check.
 */
export const CUSTOMER_SESSION_COOKIE = "__Host-sl_customer";

/** Encrypted "code sent to …" state between the sign-up/forgot screens and the code screen. */
export const CUSTOMER_PENDING_COOKIE = "__Host-sl_pending";

export interface CustomerCookieAttributes {
  readonly httpOnly: true;
  readonly secure: true;
  readonly sameSite: "lax";
  readonly path: "/";
  readonly maxAge: number;
}

const base = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

/** Upper bound for the browser (30 days); the server enforces 14 days idle and 30 days absolute. */
export const CUSTOMER_SESSION_COOKIE_OPTIONS: CustomerCookieAttributes = { ...base, maxAge: 30 * 24 * 60 * 60 };
/** Matches the pending ticket's own 30-minute lifetime. */
export const CUSTOMER_PENDING_COOKIE_OPTIONS: CustomerCookieAttributes = { ...base, maxAge: 30 * 60 };
/** Same attributes with Max-Age=0: a `__Host-` cookie is only cleared when they match. */
export const CUSTOMER_COOKIE_CLEAR: CustomerCookieAttributes = { ...base, maxAge: 0 };
