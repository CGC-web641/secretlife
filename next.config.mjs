import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { privateHeaders } from "./lib/private-headers.mjs";
import { securityHeaders } from "./lib/security-headers.mjs";

/**
 * Hosts allowed to call server actions besides the request's own host (security guide §7.1).
 * The apex redirects to www (308), so only the canonical and staging hosts are listed.
 */
const SERVER_ACTION_ORIGINS = ["www.secretlife.lk", "staging.secretlife.lk"];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    // SVG placeholders bypass the optimizer automatically (`src` ending in .svg is served as a
    // static file), so `dangerouslyAllowSVG` stays off (security guide §9, §16).
    contentDispositionType: "attachment",
    formats: ["image/avif", "image/webp"],
    // Exact hosts only, no wildcards. TODO(next-config): add the PUBLIC_ASSETS_URL host (e.g.
    // images.secretlife.lk) when catalogue images move to the public R2 bucket.
    remotePatterns: [],
  },
  experimental: {
    serverActions: { allowedOrigins: SERVER_ACTION_ORIGINS, bodySizeLimit: "1mb" },
  },
  // Global security headers first; private and secret pages then override Cache-Control and
  // Referrer-Policy for their paths. The CSP is per request, in proxy.ts.
  async headers() {
    return [...securityHeaders(), ...privateHeaders()];
  },
};
export default nextConfig;

// Makes Cloudflare bindings and vars (wrangler.jsonc + .dev.vars) available through
// getCloudflareContext() during `next dev`. No effect on builds.
void initOpenNextCloudflareForDev();
