import "server-only";

/** What a write made stale on the public site. */
export interface CacheInvalidation {
  /** `unstable_cache` tags, e.g. `catalog`, `product:<slug>`, `category:<slug>`. */
  readonly tags: readonly string[];
  /** Page paths, e.g. `/`, `/sitemap.xml`, `/products/<slug>`. */
  readonly paths: readonly string[];
}

/**
 * Marks cached public pages and data stale after an admin write. Called after the transaction
 * commits, so a rolled-back write never purges anything.
 */
export interface CacheInvalidator {
  invalidate(change: CacheInvalidation): void;
}

/** Test double: records every invalidation in order. */
export class RecordingCacheInvalidator implements CacheInvalidator {
  readonly calls: CacheInvalidation[] = [];

  invalidate(change: CacheInvalidation): void {
    this.calls.push({ tags: [...change.tags], paths: [...change.paths] });
  }

  /** Every tag and path invalidated so far, without duplicates. */
  all(): { readonly tags: string[]; readonly paths: string[] } {
    return {
      tags: [...new Set(this.calls.flatMap((c) => c.tags))],
      paths: [...new Set(this.calls.flatMap((c) => c.paths))],
    };
  }

  clear(): void {
    this.calls.length = 0;
  }
}

/** How long, and under which tags, a computed result may be reused. */
export interface CachePolicy {
  /** Cache key parts; callers include everything the result depends on (role, range…). */
  readonly key: readonly string[];
  readonly tags: readonly string[];
  readonly ttlSeconds: number;
}

/**
 * Read-through cache for expensive read models (the dashboard). The result must be plain JSON
 * (no Dates or class instances): the production cache serialises it.
 */
export interface ResultCache {
  remember<T>(policy: CachePolicy, compute: () => Promise<T>): Promise<T>;
}

/** Test double and fallback: computes every time, and counts the calls. */
export class PassThroughResultCache implements ResultCache {
  readonly keys: string[][] = [];

  remember<T>(policy: CachePolicy, compute: () => Promise<T>): Promise<T> {
    this.keys.push([...policy.key]);
    return compute();
  }
}
