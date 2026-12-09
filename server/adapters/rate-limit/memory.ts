import "server-only";
import type { Clock } from "@/server/adapters/clock";
import { decide, windowStart, type RateLimitDecision, type RateLimiter, type RateLimitRule } from "@/server/adapters/rate-limit/types";

/** In-process limiter for tests. Not shared between Worker isolates, so never used in production. */
export class MemoryRateLimiter implements RateLimiter {
  private readonly counts = new Map<string, number>();

  constructor(private readonly clock: Clock) {}

  async hit(key: string, rule: RateLimitRule): Promise<RateLimitDecision> {
    const now = this.clock.now();
    const id = `${key}|${windowStart(now, rule.windowSeconds).getTime()}`;
    const count = (this.counts.get(id) ?? 0) + 1;
    this.counts.set(id, count);
    return decide(count, rule, now);
  }
}
