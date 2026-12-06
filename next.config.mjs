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
