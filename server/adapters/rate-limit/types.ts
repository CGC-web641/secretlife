import "server-only";
import { RateLimitedError } from "@/server/lib/errors";

export interface RateLimitRule {
  readonly limit: number;
  readonly windowSeconds: number;
}

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly remaining: number;
  /** Seconds until the current window ends (0 when allowed). */
  readonly retryAfterSeconds: number;
}

/** Fixed-window rate limiter. Every call counts as one hit. */
export interface RateLimiter {
  hit(key: string, rule: RateLimitRule): Promise<RateLimitDecision>;
}

/** Start of the fixed window containing `now`, aligned to the Unix epoch. */
export function windowStart(now: Date, windowSeconds: number): Date {
  const windowMs = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

export function decide(count: number, rule: RateLimitRule, now: Date): RateLimitDecision {
  if (count <= rule.limit) return { allowed: true, remaining: rule.limit - count, retryAfterSeconds: 0 };
  const end = windowStart(now, rule.windowSeconds).getTime() + rule.windowSeconds * 1000;
  return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil((end - now.getTime()) / 1000)) };
}

/** Records a hit and throws RateLimitedError when over the limit. */
export async function enforceRateLimit(limiter: RateLimiter, key: string, rule: RateLimitRule): Promise<void> {
  const decision = await limiter.hit(key, rule);
  if (!decision.allowed) throw new RateLimitedError(decision.retryAfterSeconds);
}
