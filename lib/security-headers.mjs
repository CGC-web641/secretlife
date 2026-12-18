// Global security headers (APP_SECURITY_GUIDELINES §3.1), sent on every response through
// next.config.mjs `headers()`. Plain JS so the config can load it. The Content Security Policy is
// per request (a nonce) and per route, so proxy.ts sets it, not this list.

/** Every response. HSTS has no `preload` until every subdomain (mail included) is confirmed HTTPS. */
export const GLOBAL_SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
];

/** The admin area also turns off DNS prefetching (§3.1). */
export const ADMIN_HEADERS = [{ key: "X-DNS-Prefetch-Control", value: "off" }];

/** The `headers()` entries: global first, so the private-page entries that follow can override them. */
export function securityHeaders() {
  return [
    { source: "/:path*", headers: GLOBAL_SECURITY_HEADERS },
    { source: "/admin", headers: ADMIN_HEADERS },
    { source: "/admin/:path*", headers: ADMIN_HEADERS },
  ];
}
