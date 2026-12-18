import "server-only";
import { jsonResponse } from "@/server/lib/http";
import { requireCronSecret } from "./cron-secret";
import { handleRoute, type RouteOptions } from "./handle-route";

/**
 * `GET /api/health/deep` (prompt 15 task 8): for an external uptime monitor. Needs the CRON_SECRET
 * bearer (401 otherwise), then checks the database and the R2 sentinel. 200 `ok` or 503 `degraded`,
 * with only up/down per dependency, never error details.
 */
export function deepHealthRoute(options: Partial<RouteOptions> = {}): (request: Request, context: unknown) => Promise<Response> {
  return handleRoute({ name: "health.deep", edge: "api", ...options }, async (request, c) => {
    requireCronSecret(request, c);
    const report = await c.health.deepCheck();
    return jsonResponse(report, { status: report.status === "ok" ? 200 : 503 });
  });
}
