import "server-only";
import { NotFoundError } from "@/server/lib/errors";
import { JOB_NAMES, type JobName } from "@/shared/schemas/jobs";
import { requireCronSecret } from "./cron-secret";
import { handleRoute, type RouteOptions } from "./handle-route";

const NO_STORE = { "Cache-Control": "no-store" };

type CronContext = { readonly params: Promise<{ readonly job: string }> };

const isJobName = (value: string): value is JobName => (JOB_NAMES as readonly string[]).includes(value);

/**
 * `POST /api/cron/[job]`: the VPS fallback for Cloudflare cron triggers (prompt 12). Off (404) unless
 * `CRON_HTTP_ENABLED=true`. The bearer secret (256-bit, constant-time) authenticates it, so there's
 * no origin check and no rate limit: cron callers are never throttled (guide §10.1). The job runs as the system, exactly as from a cron trigger.
 */
export function cronRoute(options: Partial<RouteOptions> = {}): (request: Request, context: CronContext) => Promise<Response> {
  return handleRoute<CronContext>({ name: "cron.run", edge: "exempt", ...options }, async (request, c, context) => {
    if (!c.env.CRON_HTTP_ENABLED) throw new NotFoundError();
    requireCronSecret(request, c);
    const { job } = await context.params;
    if (!isJobName(job)) throw new NotFoundError("No such job.");
    const result = await c.jobs.runner.runJob(job);
    return Response.json(result, { status: result.status === "failed" ? 500 : 200, headers: NO_STORE });
  });
}

/** Only POST is allowed. */
export function cronMethodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST", ...NO_STORE } });
}
