import { NextResponse, type NextRequest } from "next/server";
import { SITE_URL } from "@/lib/site";
import { loadAppEnv } from "@/server/config/env";
import { canonicalRedirect, robotsHeader } from "@/server/http/seo-proxy";

// Next 16 "proxy" (formerly middleware), prompt 14: one-hop 308 to the canonical host in production,
// and X-Robots-Tag noindex on every non-production host and on private routes. Not an
// authorization layer; pages and services check access themselves.

export function proxy(request: NextRequest): NextResponse {
  const appEnv = loadAppEnv();
  const target = canonicalRedirect(
    { url: request.url, host: request.headers.get("host"), forwardedProto: request.headers.get("x-forwarded-proto") },
    appEnv,
    SITE_URL,
  );
  if (target) return NextResponse.redirect(target, 308);
  const response = NextResponse.next();
  const robots = robotsHeader(request.nextUrl.pathname, appEnv);
  if (robots) response.headers.set("X-Robots-Tag", robots);
  return response;
}

export const config = {
  // Everything except build assets and image optimisation (they carry no page content).
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
