import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { loadAppEnv } from "@/server/config/env";
import { robotsFor } from "@/server/modules/seo";

// Rendered per request: the environment is a runtime value on Workers, not a build-time one, so a
// build made without APP_ENV can't freeze "disallow everything" (or worse, "allow") into production.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const rules = robotsFor(loadAppEnv(), SITE_URL);
  return { rules: rules.rules, ...(rules.sitemap ? { sitemap: rules.sitemap } : {}), ...(rules.host ? { host: rules.host } : {}) };
}
