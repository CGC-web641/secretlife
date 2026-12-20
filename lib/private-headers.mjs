// Response headers for private pages, used by next.config.mjs (plain JS so the config can load it).
// Customer pages carry personal data: never stored by the browser or a shared cache (API-6).
// Proof links and order pages carry secrets or order details: also never indexed and never leaked
// through the Referer header (prompt 10).

const NO_STORE = { key: "Cache-Control", value: "private, no-store" };
const SECRET_PAGE = [NO_STORE, { key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Referrer-Policy", value: "no-referrer" }];

const PRIVATE_PATHS = ["/account", "/account/:path*", "/checkout", "/checkout/:path*", "/login", "/register", "/verify-email", "/forgot-password", "/reset-password"];
const SECRET_PATHS = ["/proof/:path*", "/newsletter/:path*", "/account/orders", "/account/orders/:path*"];

/** The `headers()` entries: later entries win for the same key, so secret pages override the plain ones. */
export function privateHeaders() {
  return [
    ...PRIVATE_PATHS.map((source) => ({ source, headers: [NO_STORE] })),
    ...SECRET_PATHS.map((source) => ({ source, headers: SECRET_PAGE })),
  ];
}
