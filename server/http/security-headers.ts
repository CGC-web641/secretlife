import "server-only";
import { isHumanCheckPath } from "@/shared/human-check-paths";

// Content Security Policy per route class (APP_SECURITY_GUIDELINES §3.2–3.4, prompt 15, ADR 0022).
// proxy.ts builds one per request. Pure: the origins come in from configuration.

export const CSP_REPORT_PATH = "/api/csp-report";
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
export const PAYHERE_ORIGINS = { sandbox: "https://sandbox.payhere.lk", live: "https://www.payhere.lk" } as const;

/** What one route needs beyond the strict baseline. */
export interface CspPolicy {
  /** Which group the route belongs to (tests and logs). */
  readonly name: "catalog" | "human" | "checkout" | "account" | "admin" | "store" | "api";
  /**
   * Dynamic pages get a per-request nonce with 'strict-dynamic'. Catalogue pages stay static/ISR
   * (SEC-3.4, prompt 17 step 4), where no nonce can exist; see ADR 0022 for their script-src.
   */
  readonly nonce: boolean;
  /** Browser → R2 signed PUT/GET (photo uploads, slips, proofs, admin media). */
  readonly r2: boolean;
  /** The card-payment form posts to PayHere's hosted checkout. */
  readonly payhere: boolean;
  /** Pages that can render the Turnstile widget: the sign-in forms, and the shop footer's newsletter form (ADR 0030). */
  readonly turnstile: boolean;
}

export interface CspSources {
  /** PayHere's hosted checkout origin, or null when card payments are disabled. */
  readonly payhereOrigin: string | null;
  /** Exact R2 S3 endpoint (`https://<account>.r2.cloudflarestorage.com`), or null when R2 isn't configured. */
  readonly r2Origin: string | null;
  /** The public bucket's base origin for catalogue images, or null. */
  readonly publicAssetsOrigin: string | null;
  /** `next dev` needs eval (React refresh) and a websocket; never in staging or production. */
  readonly dev: boolean;
}

const policy = (name: CspPolicy["name"], flags: Partial<Omit<CspPolicy, "name">>): CspPolicy => ({
  name, nonce: true, r2: false, payhere: false, turnstile: false, ...flags,
});

const CATALOG_PREFIXES = ["/collections/", "/pages/", "/feeds/"];
/** Prerendered pages with one address. */
const CATALOG_PAGES: ReadonlySet<string> = new Set(["/", "/search"]);
const isCatalogPage = (pathname: string): boolean => CATALOG_PAGES.has(pathname) || CATALOG_PREFIXES.some((prefix) => pathname.startsWith(prefix));

const under = (pathname: string, prefix: string): boolean => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** The route's CSP needs, from its path. Unknown paths get the strictest dynamic policy. */
export function policyFor(pathname: string): CspPolicy {
  if (under(pathname, "/api")) return policy("api", { nonce: false });
  if (isHumanCheckPath(pathname)) return policy("human", { turnstile: true });
  if (under(pathname, "/admin")) return policy("admin", { r2: true });
  if (under(pathname, "/checkout")) return policy("checkout", { r2: true, payhere: true });
  // Below: pages with the shop footer, whose newsletter form loads Turnstile once someone uses it.
  if (under(pathname, "/account") || under(pathname, "/proof")) return policy("account", { r2: true, turnstile: true });
  // The product page's configurator uploads customer photos straight to R2.
  if (pathname.startsWith("/products/")) return policy("catalog", { nonce: false, r2: true, turnstile: true });
  if (isCatalogPage(pathname)) return policy("catalog", { nonce: false, turnstile: true });
  if (under(pathname, "/newsletter")) return policy("store", { turnstile: true });
  return policy("store", {});
}

/** JSON and other API responses: nothing to load, nothing to frame. */
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const join = (...parts: readonly (string | null | false)[]): string => parts.filter((part): part is string => typeof part === "string" && part.length > 0).join(" ");

function scriptSrc(p: CspPolicy, nonce: string | null, s: CspSources): string {
  // 'strict-dynamic' trusts what a nonced script loads; 'self' and hosts stay for CSP2 browsers.
  const base = p.nonce && nonce ? `'self' 'nonce-${nonce}' 'strict-dynamic'` : "'self' 'unsafe-inline'";
  return join("script-src", base, p.turnstile && TURNSTILE_ORIGIN, s.dev && "'unsafe-eval'");
}

/**
 * The Content-Security-Policy value. Never `*`, `https:` or 'unsafe-eval' outside development
 * (SEC-3.2). `nonce` must be fresh per request when `policy.nonce` is true.
 */
export function buildCsp(p: CspPolicy, nonce: string | null, s: CspSources): string {
  if (p.name === "api") return API_CSP;
  const r2 = p.r2 ? s.r2Origin : null;
  return [
    "default-src 'self'",
    scriptSrc(p, nonce, s),
    "style-src 'self' 'unsafe-inline'",
    join("img-src 'self' data: blob:", s.publicAssetsOrigin, r2),
    "font-src 'self'",
    join("connect-src 'self'", r2, s.dev && "ws:"),
    `frame-src ${p.turnstile ? TURNSTILE_ORIGIN : "'none'"}`,
    join("form-action 'self'", p.payhere && s.payhereOrigin),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    s.dev ? null : "upgrade-insecure-requests",
    `report-uri ${CSP_REPORT_PATH}`,
    "report-to csp",
  ]
    .filter((directive): directive is string => directive !== null)
    .join("; ");
}

/** `Reporting-Endpoints` value naming the `csp` group used by `report-to`. */
export const REPORTING_ENDPOINTS = `csp="${CSP_REPORT_PATH}"`;

/** The header name: enforced, or report-only while the owner hasn't switched enforcement on (SEC-3.1). */
export const cspHeaderName = (enforce: boolean): string => (enforce ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only");

/** 128 random bits, base64. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
