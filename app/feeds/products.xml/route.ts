import { SITE_URL } from "@/lib/site";
import { seoPages } from "@/server/http/seo-pages";
import { FEED_CONTENT_TYPE, productFeedXml } from "@/server/modules/seo";

// Product feed for Google Merchant Center and Meta Commerce Manager (prompt 14). Built from the
// cached catalogue (1 h, purged by catalogue writes) and served with a 1-hour shared cache.
export const revalidate = 3600;

export async function GET(): Promise<Response> {
  const { generatedAt, ...data } = await seoPages.feed();
  const xml = productFeedXml({ origin: SITE_URL, ...data, now: new Date(generatedAt) });
  return new Response(xml, {
    headers: {
      "Content-Type": FEED_CONTENT_TYPE,
      "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
