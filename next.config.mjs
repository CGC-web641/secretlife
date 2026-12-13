import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { privateHeaders } from "./lib/private-headers.mjs";

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Placeholder art is SVG. Remove this once real product photos (JPG/WebP) are in place.
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    formats: ["image/avif", "image/webp"],
  },
  // Private and secret pages: no-store, plus noindex and no-referrer for proof links and orders.
  async headers() {
    return privateHeaders();
  },
};
export default nextConfig;

// Makes Cloudflare bindings and vars (wrangler.jsonc + .dev.vars) available through
// getCloudflareContext() during `next dev`. No effect on builds.
void initOpenNextCloudflareForDev();
