// Where to send a customer after login or verification (prompt 03B). Client-safe and pure.
// Only same-site relative paths under these prefixes are allowed, so a crafted
// `?returnTo=` can never send someone to another site (open redirect, ASVS 5.1.5).

export const RETURN_TO_PREFIXES = ["/checkout", "/account", "/products", "/collections", "/proof"] as const;
export const DEFAULT_RETURN_TO = "/account";

const MAX_LENGTH = 300;
// Letters, digits and the URL characters our own paths and query strings use. No backslash,
// no whitespace or control characters, no "%" (so nothing can be hidden in an encoding).
const SAFE_PATH = /^\/[A-Za-z0-9\-._~/?=&]*$/;

/** True for an allowlisted relative path such as `/checkout` or `/products/rose-frame?size=a4`. */
export function isSafeReturnTo(value: string): boolean {
  if (value.length === 0 || value.length > MAX_LENGTH) return false;
  if (!SAFE_PATH.test(value) || value.startsWith("//")) return false;
  const path = value.split("?")[0] ?? "";
  if (path.split("/").some((segment) => segment === "..")) return false;
  return RETURN_TO_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** The value when it is safe, otherwise the account overview. */
export function safeReturnTo(value: string | null | undefined): string {
  return value != null && isSafeReturnTo(value) ? value : DEFAULT_RETURN_TO;
}
