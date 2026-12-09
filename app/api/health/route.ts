import { handleRoute } from "@/server/http/handle-route";
import { jsonResponse } from "@/server/lib/http";

/** Uptime check: `{ status, checks: { database }, time }`. 200 when healthy, 503 when degraded. */
export const GET = handleRoute({ name: "health" }, async (_request, c) => {
  await c.enforceRateLimit(`health:${c.rc.ip ?? "unknown"}`, { limit: 60, windowSeconds: 60 });
  const report = await c.health.check();
  return jsonResponse(report, { status: report.status === "ok" ? 200 : 503 });
});
