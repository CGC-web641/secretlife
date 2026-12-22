import "server-only";
import { unstable_cache } from "next/cache";
import { createPublicContainer } from "@/server/container";
import type { HomeContentDto } from "@/shared/schemas/settings";
import { catalogCacheKey } from "./catalog-pages";

async function read(): Promise<HomeContentDto> {
  const container = createPublicContainer();
  try {
    return await container.settings.home.content();
  } finally {
    await container.dispose();
  }
}

/** The owner's banners, pop-up, offers panel and customer comments. Cached for an hour; a settings save purges it at once. */
export const homeContent = (): Promise<HomeContentDto> =>
  unstable_cache(read, catalogCacheKey(["settings", "home-content"]), { tags: ["settings"], revalidate: 3600 })();
