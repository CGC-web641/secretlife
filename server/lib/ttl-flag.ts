import "server-only";

export interface TtlFlagOptions {
  readonly ttlMs: number;
  /** Used until the first successful load, and when loads keep failing. */
  readonly fallback: boolean;
  readonly now?: () => number;
  /** Called once per failed refresh (never with the error's details: they may hold a connection string). */
  readonly onError?: () => void;
}

/**
 * A boolean read at most once per `ttlMs` per isolate, shared by concurrent callers. A failed
 * refresh keeps the last good value (or the fallback) and retries after the next `ttlMs`.
 */
export function createTtlFlag(load: () => Promise<boolean>, options: TtlFlagOptions): () => Promise<boolean> {
  const now = options.now ?? Date.now;
  let value = options.fallback;
  let expiresAt = 0;
  let pending: Promise<boolean> | null = null;
  const refresh = async (): Promise<boolean> => {
    try {
      value = await load();
    } catch {
      options.onError?.();
    } finally {
      expiresAt = now() + options.ttlMs;
      pending = null;
    }
    return value;
  };
  return () => {
    if (now() < expiresAt) return Promise.resolve(value);
    pending ??= refresh();
    return pending;
  };
}
