import "server-only";
import { safeReturnTo } from "@/shared/return-to";

export const CUSTOMER_LOGIN_PATH = "/login";
export const VERIFY_EMAIL_PATH = "/verify-email";

/** `/login?returnTo=…` with the target validated against the allowlist (open-redirect safe). */
export function loginPath(returnTo: string): string {
  return `${CUSTOMER_LOGIN_PATH}?returnTo=${encodeURIComponent(safeReturnTo(returnTo))}`;
}

/**
 * Where a page that needs a customer sends the visitor, or null to let them in.
 * Signed out → login (coming back afterwards); `verified` pages also need a confirmed email.
 */
export function customerGateRedirect(
  identity: { readonly verified: boolean } | null,
  options: { readonly returnTo: string; readonly verified: boolean },
): string | null {
  if (!identity) return loginPath(options.returnTo);
  if (options.verified && !identity.verified) return VERIFY_EMAIL_PATH;
  return null;
}
