import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { catalogPages } from "@/server/http/catalog-pages";
import { SPECIAL_COLLECTIONS } from "@/shared/catalog";

/** Purged with the `catalog` tag on every admin catalogue write (revalidatePath("/sitemap.xml")). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const { products, categories } = await catalogPages.slugs();
  return [
    { url: SITE_URL, lastModified: now, changeFrequency: "daily", priority: 1 },
    ...[...new Set([...SPECIAL_COLLECTIONS, ...categories])].map((s) => ({
      url: `${SITE_URL}/collections/${s}`, lastModified: now, changeFrequency: "daily" as const, priority: 0.8,
    })),
    ...products.map((s) => ({ url: `${SITE_URL}/products/${s}`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...["how-it-works", "size-guide", "photo-tips", "shipping", "contact"].map((s) => ({ url: `${SITE_URL}/pages/${s}`, lastModified: now, priority: 0.4 })),
  ];
}
