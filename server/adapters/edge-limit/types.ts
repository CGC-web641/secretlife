import "server-only";

/**
 * Route groups of the Workers Rate Limiting bindings (security guide §10.2, prompt 17). `report` is
 * the CSP report endpoint's own budget (guide §7.4: 30 / min per IP).
 */
export type EdgeGroup = "auth" | "write" | "api" | "report";

/** Flood control in front of any database, email or R2 work. Approximate and per location. */
export interface EdgeLimiter {
  /** True when the request may go on; false when `key` is over its group's limit. */
  check(group: EdgeGroup, key: string): Promise<boolean>;
}

/** The binding names and budgets, as declared in every wrangler.jsonc environment. */
export const EDGE_LIMITS: Readonly<Record<EdgeGroup, { readonly binding: string; readonly limit: number; readonly periodSeconds: 10 | 60 }>> = {
  auth: { binding: "RL_AUTH", limit: 10, periodSeconds: 60 },
  write: { binding: "RL_WRITE", limit: 20, periodSeconds: 60 },
  api: { binding: "RL_API", limit: 100, periodSeconds: 60 },
  report: { binding: "RL_REPORT", limit: 30, periodSeconds: 60 },
};

/** Seconds a rejected client is told to wait (the longest period). */
export const EDGE_RETRY_AFTER_SECONDS = 60;
