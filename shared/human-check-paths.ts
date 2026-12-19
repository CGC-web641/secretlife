/**
 * Sign-in and sign-up pages that render the Turnstile widget. Their Content Security Policy allows
 * Turnstile and nothing else extra (ADR 0022), so it differs from the pages around them.
 */
const HUMAN_CHECK_PATHS: ReadonlySet<string> = new Set(["/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/admin/login", "/admin/forgot-password"]);

export const isHumanCheckPath = (pathname: string): boolean => HUMAN_CHECK_PATHS.has(pathname);
