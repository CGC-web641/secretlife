import type { MetadataRoute } from "next";
import { activeProducts, categories } from "@/features/catalog";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: SITE_URL, lastModified: now, changeFrequency: "daily", priority: 1 },
    ...["personalised", "new-arrivals", "special-offers", ...categories.filter((c) => c.visible).map((c) => c.slug)].map((s) => ({
      url: `${SITE_URL}/collections/${s}`, lastModified: now, changeFrequency: "daily" as const, priority: 0.8,
    })),
    ...activeProducts().map((p) => ({ url: `${SITE_URL}/products/${p.slug}`, lastModified: new Date(p.createdAt), changeFrequency: "weekly" as const, priority: 0.7 })),
    ...["how-it-works", "size-guide", "photo-tips", "shipping", "contact"].map((s) => ({ url: `${SITE_URL}/pages/${s}`, lastModified: now, priority: 0.4 })),
  ];
}
