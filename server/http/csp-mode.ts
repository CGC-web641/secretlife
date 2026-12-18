import "server-only";
import { readCspEnforced } from "@/server/lib/edge-settings";
import { JsonLogger } from "@/server/lib/logger";
import { createTtlFlag } from "@/server/lib/ttl-flag";

/** How long an isolate keeps the CSP mode: flipping the setting takes effect within this. */
export const CSP_MODE_TTL_MS = 60_000;

/**
 * Whether the CSP is enforced, from the owner's `csp_enforce` setting (prompt 15). One query per
 * isolate per minute; without a database, or while reads fail, it stays report-only.
 */
export function createCspMode(databaseUrl: string | null): () => Promise<boolean> {
  if (!databaseUrl) return () => Promise.resolve(false);
  const url = databaseUrl;
  return createTtlFlag(() => readCspEnforced(url), {
    ttlMs: CSP_MODE_TTL_MS,
    fallback: false,
    // Not the container's logger: importing the container would bundle every module into the proxy.
    onError: () => new JsonLogger({ level: "info", now: () => new Date() }).warn("csp.mode_unavailable", {}),
  });
}
