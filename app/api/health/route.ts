import { handleRoute } from "@/server/http/handle-route";
import { jsonResponse } from "@/server/lib/http";

// @public: uptime check; answers only ok/degraded
/** Uptime check: `{ status, checks: { database }, time }`. 200 when healthy, 503 when degraded. */
export const GET = handleRoute({ name: "health", edge: "api" }, async (_request, c) => {
  const report = await c.health.check();
  return jsonResponse(report, { status: report.status === "ok" ? 200 : 503 });
});
