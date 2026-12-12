import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import type { CacheInvalidation, CacheInvalidator } from "./types";

/**
 * Next.js cache invalidation. `{ expire: 0 }` expires the entries at once, so the next visit
 * renders fresh data (the owner sees "Live on site" straight after saving); inside a server action
 * it also refreshes the admin page that made the change.
 */
export class NextCacheInvalidator implements CacheInvalidator {
  invalidate(change: CacheInvalidation): void {
    for (const tag of new Set(change.tags)) revalidateTag(tag, { expire: 0 });
    for (const path of new Set(change.paths)) revalidatePath(path);
  }
}
