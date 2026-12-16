import "server-only";

// robots.txt rules (prompt 14, SEO guide §10.2). Pure: the route passes the environment in.

export type AppEnv = "development" | "test" | "staging" | "production";

/** Private areas: staff, checkout, APIs, and the token and account pages. */
export const DISALLOWED_IN_PRODUCTION = ["/admin", "/checkout", "/api/", "/order/", "/proof/", "/account", "/cart"] as const;

export interface RobotsRules {
  readonly rules: { readonly userAgent: string; readonly allow?: string; readonly disallow: string | string[] }[];
  readonly sitemap?: string;
  readonly host?: string;
}

/**
 * Production: crawl the shop, not the private areas, and here is the sitemap.
 * Anywhere else (staging, previews, local): crawl nothing, and no sitemap to follow.
 */
export function robotsFor(appEnv: AppEnv, origin: string): RobotsRules {
  if (appEnv !== "production") return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: [...DISALLOWED_IN_PRODUCTION] }],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
