import { NextResponse, type NextRequest } from "next/server";
import { SITE_URL } from "@/lib/site";
import { loadEdgeConfig, type EdgeConfig } from "@/server/config/env";
import { createCspMode } from "@/server/http/csp-mode";
import { buildCsp, cspHeaderName, newNonce, PAYHERE_ORIGINS, policyFor, REPORTING_ENDPOINTS, type CspSources } from "@/server/http/security-headers";
import { canonicalRedirect, robotsHeader } from "@/server/http/seo-proxy";

// Next 16 "proxy" (formerly middleware). Prompt 14: one-hop 308 to the canonical host in production,
// X-Robots-Tag on private routes and non-production hosts. Prompt 15: the per-route Content
// Security Policy with a fresh nonce (report-only until the owner enforces it), and the
// `x-middleware-subrequest` header stripped (CVE-2025-29927, defence in depth). Global headers come
// from next.config.mjs. Not an authorization layer: pages and services check access themselves.

let cspMode: (() => Promise<boolean>) | null = null;

/** Built once per isolate (the database URL doesn't change while it runs). */
function cspEnforced(config: EdgeConfig): Promise<boolean> {
  cspMode ??= createCspMode(config.databaseUrl);
  return cspMode();
}

function cspSources(config: EdgeConfig): CspSources {
  return {
    // No PayHere in checkout's form-action while card payments are off.
    payhereOrigin: config.payhereMode === "disabled" ? null : PAYHERE_ORIGINS[config.payhereMode],
    r2Origin: config.r2AccountId ? `https://${config.r2AccountId}.r2.cloudflarestorage.com` : null,
    publicAssetsOrigin: config.publicAssetsUrl ? new URL(config.publicAssetsUrl).origin : null,
    dev: config.appEnv === "development",
  };
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const config = loadEdgeConfig();
  const target = canonicalRedirect(
    { url: request.url, host: request.headers.get("host"), forwardedProto: request.headers.get("x-forwarded-proto") },
    config.appEnv,
    SITE_URL,
  );
  if (target) return NextResponse.redirect(target, 308);

  const pathname = request.nextUrl.pathname;
  const policy = policyFor(pathname);
  const nonce = policy.nonce ? newNonce() : null;
  const csp = buildCsp(policy, nonce, cspSources(config));
  const header = cspHeaderName(await cspEnforced(config));

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-middleware-subrequest");
  if (nonce) {
    // Next reads the nonce from the request's CSP header and stamps it on its own scripts.
    requestHeaders.set(header, csp);
    requestHeaders.set("x-nonce", nonce);
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(header, csp);
  response.headers.set("Reporting-Endpoints", REPORTING_ENDPOINTS);
  const robots = robotsHeader(pathname, config.appEnv);
  if (robots) response.headers.set("X-Robots-Tag", robots);
  return response;
}

export const config = {
  // Everything except build assets and image optimisation (they carry no page content).
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
