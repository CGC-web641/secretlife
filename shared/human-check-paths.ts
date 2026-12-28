/**
 * Sign-in and sign-up pages that render the Turnstile widget. Their Content Security Policy is
 * named "human"; it allows what the rest of their area allows (ADR 0022, ADR 0038).
 */
const HUMAN_CHECK_PATHS: ReadonlySet<string> = new Set(["/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/admin/login", "/admin/forgot-password"]);

export const isHumanCheckPath = (pathname: string): boolean => HUMAN_CHECK_PATHS.has(pathname);
