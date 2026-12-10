import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Placeholder art is SVG. Remove this once real product photos (JPG/WebP) are in place.
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    formats: ["image/avif", "image/webp"],
  },
  // Customer pages carry personal data: never stored by the browser or a shared cache (API-6).
  async headers() {
    const privatePaths = ["/account", "/account/:path*", "/checkout", "/checkout/:path*", "/login", "/register", "/verify-email", "/forgot-password", "/reset-password"];
    return privatePaths.map((source) => ({ source, headers: [{ key: "Cache-Control", value: "private, no-store" }] }));
  },
};
export default nextConfig;

// Makes Cloudflare bindings and vars (wrangler.jsonc + .dev.vars) available through
// getCloudflareContext() during `next dev`. No effect on builds.
void initOpenNextCloudflareForDev();
