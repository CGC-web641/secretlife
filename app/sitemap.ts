import type { MetadataRoute } from "next";
import { indexableInfoPages } from "@/features/info-pages";
import { SITE_URL } from "@/lib/site";
import { seoPages } from "@/server/http/seo-pages";
import { buildSitemap } from "@/server/modules/seo";

// Real lastModified dates from updated_at, product images, only published content (prompt 14).
// One file holds 50 000 URLs; switch to generateSitemaps only past 5 000 (SEO guide §9).
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { products, categories } = await seoPages.sitemap();
  return buildSitemap({ origin: SITE_URL, products, categories, infoPages: indexableInfoPages() }).map((e) => ({ ...e }));
}
