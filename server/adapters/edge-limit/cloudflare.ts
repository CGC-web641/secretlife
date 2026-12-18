import "server-only";
import type { Logger } from "@/server/lib/logger";
import { EDGE_LIMITS, type EdgeGroup, type EdgeLimiter } from "./types";

/** The Workers Rate Limiting binding's API. */
export interface RateLimitBinding {
  limit(options: { readonly key: string }): Promise<{ readonly success: boolean }>;
}

const isBinding = (value: unknown): value is RateLimitBinding =>
  typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function";

/** Once per minute per isolate: a missing binding must be noticed, not flood the logs. */
const UNAVAILABLE_LOG_INTERVAL_MS = 60_000;
let lastUnavailableLog = Number.NEGATIVE_INFINITY;
let unavailableCount = 0;

/** How many checks failed open in this isolate (a metric; read by tests and health checks). */
export const edgeLimitUnavailableCount = (): number => unavailableCount;

export interface CloudflareEdgeLimiterOptions {
  /** Looks a binding up by name in the Worker's env (container.ts reads the platform). */
  readonly binding: (name: string) => unknown;
  readonly log: Logger;
  readonly now: () => number;
}

/**
 * Workers Rate Limiting bindings (RL_AUTH, RL_WRITE, RL_API, RL_REPORT). **Fails open, loudly:**
 * a missing or failing binding lets the request through, logs `edge_limit_unavailable` at most
 * once a minute and counts it. The exact Postgres counters still guard the sensitive actions.
 */
export class CloudflareEdgeLimiter implements EdgeLimiter {
  constructor(private readonly options: CloudflareEdgeLimiterOptions) {}

  async check(group: EdgeGroup, key: string): Promise<boolean> {
    const name = EDGE_LIMITS[group].binding;
    const binding = this.options.binding(name);
    if (!isBinding(binding)) return this.unavailable(name, "missing");
    try {
      return (await binding.limit({ key })).success;
    } catch {
      return this.unavailable(name, "error");
    }
  }

  private unavailable(binding: string, reason: "missing" | "error"): true {
    unavailableCount += 1;
    const now = this.options.now();
    if (now - lastUnavailableLog >= UNAVAILABLE_LOG_INTERVAL_MS) {
      lastUnavailableLog = now;
      this.options.log.warn("edge_limit_unavailable", { binding, reason, failedOpen: unavailableCount });
    }
    return true;
  }
}
