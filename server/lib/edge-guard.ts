import "server-only";
import { EDGE_RETRY_AFTER_SECONDS, type EdgeGroup, type EdgeLimiter } from "@/server/adapters/edge-limit/types";
import type { SecurityCounters } from "@/server/adapters/security-counters/buffer";
import { RateLimitedError } from "@/server/lib/errors";

export type { EdgeGroup } from "@/server/adapters/edge-limit/types";

/**
 * Per-IP flood control from the Workers Rate Limiting binding (guide §10.2), called by `runAction`
 * and `handleRoute` before any database work. @throws RateLimitedError (429, Retry-After 60).
 */
export async function edgeGuard(limiter: EdgeLimiter, group: EdgeGroup, ip: string | undefined): Promise<void> {
  if (await limiter.check(group, ip ?? "unknown")) return;
  throw new RateLimitedError(EDGE_RETRY_AFTER_SECONDS);
}

/**
 * Counts a 429 instead of logging it: a flood must not become a log flood. Returns true when the
 * error was a rate-limit rejection (the caller then skips its log line).
 */
export function countRejection(counters: SecurityCounters | undefined, error: unknown): boolean {
  if (!(error instanceof RateLimitedError)) return false;
  counters?.record("rate_limited");
  return true;
}
