import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Placeholder art is SVG. Remove this once real product photos (JPG/WebP) are in place.
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    formats: ["image/avif", "image/webp"],
  },
};
export default nextConfig;

// Makes Cloudflare bindings and vars (wrangler.jsonc + .dev.vars) available through
// getCloudflareContext() during `next dev`. No effect on builds.
void initOpenNextCloudflareForDev();
