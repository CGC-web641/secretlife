import { NextRequest } from "next/server";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_HEADERS, GLOBAL_SECURITY_HEADERS, securityHeaders } from "@/lib/security-headers.mjs";
import { buildCsp, policyFor, type CspSources } from "../security-headers";

// Prompt 15 task 1 / security guide §3: the per-route CSP from proxy.ts, report-only versus
// enforced by the `csp_enforce` setting, the global headers, and the stripped subrequest header.

const enforced = vi.hoisted(() => ({ value: false, reads: 0 }));
vi.mock("@/server/lib/edge-settings", () => ({
  readCspEnforced: async () => {
    enforced.reads += 1;
    return enforced.value;
  },
}));

const R2 = "https://acc123.r2.cloudflarestorage.com";
const SANDBOX = "https://sandbox.payhere.lk";
const TURNSTILE = "https://challenges.cloudflare.com";

/** A fresh proxy module per test: its CSP-mode cache lives for the isolate. */
async function freshProxy() {
  vi.resetModules();
  return (await import("@/proxy")).proxy;
}

async function get(path: string, headers: Record<string, string> = {}) {
  const proxy = await freshProxy();
  return proxy(new NextRequest(`https://staging.secretlife.lk${path}`, { headers: { host: "staging.secretlife.lk", ...headers } }));
}

const cspOf = (response: Response): string => response.headers.get("Content-Security-Policy-Report-Only") ?? response.headers.get("Content-Security-Policy") ?? "";
const directive = (csp: string, name: string): string => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

beforeEach(() => {
  enforced.value = false;
  enforced.reads = 0;
  vi.stubEnv("APP_ENV", "staging");
  vi.stubEnv("PAYHERE_MODE", "sandbox");
  vi.stubEnv("R2_ACCOUNT_ID", "acc123");
  vi.stubEnv("DATABASE_URL", "postgres://user:pass@db.example/secretlife");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("route classes", () => {
  // ADR 0038: in-app navigation keeps the first page's CSP, so a whole area shares its allowances.
  const SHOP_PAGES = ["/", "/search", "/collections/birthday", "/pages/shipping", "/products/classic-frame", "/login", "/register", "/verify-email", "/checkout", "/checkout/success", "/account", "/account/orders/SL1", "/proof/tok", "/newsletter/confirm/tok", "/unknown"];
  const ADMIN_PAGES = ["/admin", "/admin/orders", "/admin/login", "/admin/forgot-password"];

  it("lets every page reach R2, so uploads work however the visitor arrived (home → product, sign-in → admin)", async () => {
    for (const path of [...SHOP_PAGES, ...ADMIN_PAGES]) {
      const csp = cspOf(await get(path));
      expect({ path, connect: directive(csp, "connect-src"), img: directive(csp, "img-src") }).toEqual({
        path, connect: `connect-src 'self' ${R2}`, img: `img-src 'self' data: blob: ${R2}`,
      });
    }
  });

  it("lets every shop page post to PayHere (sign-in returns to checkout in-app), and no admin page", async () => {
    for (const path of SHOP_PAGES) {
      expect({ path, form: directive(cspOf(await get(path)), "form-action") }).toEqual({ path, form: `form-action 'self' ${SANDBOX}` });
    }
    for (const path of ADMIN_PAGES) {
      expect({ path, csp: cspOf(await get(path)) }).toEqual({ path, csp: expect.not.stringContaining("payhere") });
    }
  });

  it("keeps PayHere out of form-action while card payments are disabled", async () => {
    vi.stubEnv("PAYHERE_MODE", "disabled");
    for (const path of ["/", "/products/classic-frame", "/checkout"]) {
      expect({ path, form: directive(cspOf(await get(path)), "form-action") }).toEqual({ path, form: "form-action 'self'" });
    }
  });

  it("allows Turnstile on every page, for the sign-in forms and the shop footer's newsletter form (ADR 0030)", async () => {
    for (const path of [...SHOP_PAGES, ...ADMIN_PAGES]) {
      const csp = cspOf(await get(path));
      expect({ path, script: directive(csp, "script-src"), frame: directive(csp, "frame-src") }).toEqual({
        path, script: expect.stringContaining(TURNSTILE), frame: `frame-src ${TURNSTILE}`,
      });
    }
  });

  it("names R2 by its exact account host, never a wildcard, and leaves it out when R2 isn't configured", async () => {
    expect(cspOf(await get("/"))).not.toContain("*.r2.cloudflarestorage.com");
    vi.stubEnv("R2_ACCOUNT_ID", "");
    expect(cspOf(await get("/products/classic-frame"))).not.toContain("r2.cloudflarestorage");
  });

  it("gives dynamic pages a nonce with strict-dynamic, and static catalogue pages none", async () => {
    for (const path of ["/checkout", "/account", "/admin", "/login"]) {
      expect(directive(cspOf(await get(path)), "script-src")).toMatch(/^script-src 'self' 'nonce-[A-Za-z0-9+/]+=*' 'strict-dynamic'/u);
    }
    // Static/ISR pages can't carry a per-request nonce (ADR 0022).
    for (const path of ["/", "/products/classic-frame", "/collections/birthday"]) {
      const response = await get(path);
      expect(directive(cspOf(response), "script-src")).toBe(`script-src 'self' 'unsafe-inline' ${TURNSTILE}`);
      expect(response.headers.get("x-middleware-request-x-nonce")).toBeNull();
    }
  });

  it("keeps the strict baseline everywhere and locks API responses down", async () => {
    const csp = cspOf(await get("/products/classic-frame"));
    for (const d of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "upgrade-insecure-requests", "report-uri /api/csp-report", "report-to csp"]) {
      expect(csp).toContain(d);
    }
    expect(csp).not.toMatch(/unsafe-eval|\*|https: /u);
    expect(cspOf(await get("/api/health"))).toBe("default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  });

  it("adds eval and websockets only for local development", () => {
    const sources: CspSources = { payhereOrigin: SANDBOX, r2Origin: null, publicAssetsOrigin: null, dev: true };
    const dev = buildCsp(policyFor("/checkout"), "abc", sources);
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "connect-src")).toBe("connect-src 'self' ws:");
    expect(dev).not.toContain("upgrade-insecure-requests");
    expect(buildCsp(policyFor("/checkout"), "abc", { ...sources, dev: false })).not.toContain("unsafe-eval");
  });
});

describe("nonce", () => {
  it("is fresh per request and handed to Next in the request headers", async () => {
    const proxy = await freshProxy();
    const nonces = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const response = await proxy(new NextRequest("https://staging.secretlife.lk/checkout", { headers: { host: "staging.secretlife.lk" } }));
      const nonce = /'nonce-([^']+)'/u.exec(cspOf(response))?.[1];
      expect(nonce).toBeDefined();
      expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
      nonces.add(nonce ?? "");
    }
    expect(nonces.size).toBe(20);
  });
});

describe("report-only versus enforced", () => {
  it("reports only by default, with the reporting endpoint named", async () => {
    const response = await get("/");
    expect(response.headers.get("Content-Security-Policy-Report-Only")).toContain("default-src 'self'");
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
    expect(response.headers.get("Reporting-Endpoints")).toBe('csp="/api/csp-report"');
  });

  it("enforces once the owner switches csp_enforce on, with no deploy", async () => {
    enforced.value = true;
    const response = await get("/checkout");
    expect(response.headers.get("Content-Security-Policy")).toContain("'strict-dynamic'");
    expect(response.headers.get("Content-Security-Policy-Report-Only")).toBeNull();
  });

  it("reads the setting at most once a minute per isolate", async () => {
    const proxy = await freshProxy();
    for (let i = 0; i < 5; i += 1) await proxy(new NextRequest("https://staging.secretlife.lk/", { headers: { host: "staging.secretlife.lk" } }));
    expect(enforced.reads).toBe(1);
  });

  it("stays report-only without a database", async () => {
    vi.stubEnv("DATABASE_URL", "");
    enforced.value = true;
    expect((await get("/")).headers.get("Content-Security-Policy")).toBeNull();
    expect(enforced.reads).toBe(0);
  });
});

describe("request hardening", () => {
  it("strips x-middleware-subrequest before the request reaches the app", async () => {
    const response = await get("/admin", { "x-middleware-subrequest": "middleware:middleware:middleware" });
    expect(response.headers.get("x-middleware-request-x-middleware-subrequest")).toBeNull();
    expect(response.headers.get("x-middleware-override-headers") ?? "").not.toContain("x-middleware-subrequest");
  });
});

describe("global headers (next.config.mjs)", () => {
  it("sends every §3.1 header on every path, and DNS prefetch off on admin", () => {
    const keys = Object.fromEntries(GLOBAL_SECURITY_HEADERS.map((h) => [h.key, h.value]));
    expect(keys).toEqual({
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-site",
    });
    const entries = securityHeaders();
    expect(entries[0]).toEqual({ source: "/:path*", headers: GLOBAL_SECURITY_HEADERS });
    expect(entries.filter((e) => e.headers === ADMIN_HEADERS).map((e) => e.source)).toEqual(["/admin", "/admin/:path*"]);
  });

  it("lets private pages override the global Referrer-Policy (the merged next.config order)", async () => {
    const config = (await import("@/next.config.mjs")).default;
    const rules = (await config.headers?.()) ?? [];
    const merged = (pathname: string): Record<string, string> => {
      const out: Record<string, string> = {};
      for (const rule of rules) {
        if (getPathMatch(rule.source)(pathname) === false) continue;
        for (const { key, value } of rule.headers) out[key] = value;
      }
      return out;
    };
    expect(merged("/proof/abc")).toMatchObject({ "Referrer-Policy": "no-referrer", "Strict-Transport-Security": "max-age=63072000; includeSubDomains" });
    expect(merged("/products/frame")).toMatchObject({ "Referrer-Policy": "strict-origin-when-cross-origin", "X-Frame-Options": "DENY" });
    expect(merged("/admin/orders")).toMatchObject({ "X-DNS-Prefetch-Control": "off" });
    expect(merged("/products/frame")["X-DNS-Prefetch-Control"]).toBeUndefined();
  });

  it("turns off x-powered-by and limits server actions to our hosts", async () => {
    const config = (await import("@/next.config.mjs")).default;
    expect(config.poweredByHeader).toBe(false);
    expect(config.images?.dangerouslyAllowSVG).toBeUndefined();
    // One exact host, no wildcards: the public catalogue bucket (ADR 0025).
    expect(config.images?.remotePatterns).toEqual([{ protocol: "https", hostname: "images.secretlife.lk" }]);
    expect(config.experimental?.serverActions).toEqual({ allowedOrigins: ["www.secretlife.lk", "staging.secretlife.lk"], bodySizeLimit: "1mb" });
  });
});
