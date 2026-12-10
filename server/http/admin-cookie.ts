import "server-only";

/**
 * The staff session cookie (prompt 03). `__Host-` makes the browser insist on Secure, Path=/ and
 * no Domain. SameSite=Strict: staff never arrive from another site with a session they need.
 * Customers get a different cookie (prompt 03B), so the two identities never mix.
 */
export const ADMIN_SESSION_COOKIE = "__Host-sl_session";

/** Upper bound for the browser; the server enforces the real idle and absolute limits. */
const MAX_AGE_SECONDS = 8 * 60 * 60;

export interface CookieAttributes {
  readonly httpOnly: true;
  readonly secure: true;
  readonly sameSite: "strict";
  readonly path: "/";
  readonly maxAge: number;
}

export const ADMIN_SESSION_COOKIE_OPTIONS: CookieAttributes = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/",
  maxAge: MAX_AGE_SECONDS,
};

/** Same attributes with Max-Age=0: a `__Host-` cookie is only cleared when they match. */
export const ADMIN_SESSION_COOKIE_CLEAR: CookieAttributes = { ...ADMIN_SESSION_COOKIE_OPTIONS, maxAge: 0 };
