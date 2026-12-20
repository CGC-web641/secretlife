import "server-only";

// Request-level SEO rules for proxy.ts (prompt 14): the X-Robots-Tag header and the canonical-host
// redirect. Pure decisions over the URL and headers, so they can be tested without a server.
// Not a security control: authorization stays in each page and service (CVE-2025-29927).

export type AppEnv = "development" | "test" | "staging" | "production";

export const NOINDEX_VALUE = "noindex, nofollow";

/**
 * Private paths: staff, checkout, account and sign-in pages, token links (proofs, staff invites and
 * resets) and APIs. Matched on the path segment, so `/accountant` would not match `/account`.
 */
export const PRIVATE_PREFIXES = [
  "/admin", "/checkout", "/cart", "/account", "/proof", "/order", "/newsletter", "/api",
  "/login", "/register", "/verify-email", "/forgot-password", "/reset-password",
] as const;

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** The X-Robots-Tag value for a response, or null to leave it indexable. */
export function robotsHeader(pathname: string, appEnv: AppEnv): string | null {
  return appEnv !== "production" || isPrivatePath(pathname) ? NOINDEX_VALUE : null;
}

export interface IncomingRequest {
  /** The full request URL as the runtime sees it. */
  readonly url: string;
  /** Host and protocol headers from the edge, when present. */
  readonly host?: string | null;
  readonly forwardedProto?: string | null;
}

/**
 * Where a production request should go instead, or null to serve it. Anything not on the canonical
 * origin (the apex domain, a raw *.workers.dev host, plain http) goes there in one 308 hop, path
 * and query kept. APIs are left alone: the PayHere notify and cron callers use the URL configured
 * for them, and a redirect would only add a hop for a POST.
 */
export function canonicalRedirect(request: IncomingRequest, appEnv: AppEnv, canonicalOrigin: string): string | null {
  if (appEnv !== "production") return null;
  const url = new URL(request.url);
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return null;
  const canonical = new URL(canonicalOrigin);
  const host = (request.host ?? url.host).toLowerCase();
  const proto = (request.forwardedProto ?? url.protocol.replace(/:$/u, "")).split(",")[0]?.trim().toLowerCase();
  if (host === canonical.host && proto === canonical.protocol.replace(/:$/u, "")) return null;
  return `${canonical.origin}${url.pathname}${url.search}`;
}
