import "server-only";
import type { Container } from "@/server/container";
import { timingSafeEqual } from "@/server/lib/crypto";
import { NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import { JOB_NAMES, type JobName } from "@/shared/schemas/jobs";
import { handleRoute, type RouteOptions } from "./handle-route";

/** Calls per client IP per minute, counted before the secret is checked (slows guessing). */
export const CRON_ROUTE_RATE_LIMIT = { limit: 30, windowSeconds: 60 } as const;
const NO_STORE = { "Cache-Control": "no-store" };

type CronContext = { readonly params: Promise<{ readonly job: string }> };

const isJobName = (value: string): value is JobName => (JOB_NAMES as readonly string[]).includes(value);

/** `Authorization: Bearer <CRON_SECRET>`, compared in constant time. No secret configured: nobody passes. */
function requireCronSecret(request: Request, c: Container): void {
  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  const secret = c.env.CRON_SECRET;
  const ok = timingSafeEqual(provided, secret ?? "");
  if (!ok || secret === undefined || provided === "") throw new UnauthorizedError("Not allowed.");
}

/**
 * `POST /api/cron/[job]`: the VPS fallback for Cloudflare cron triggers (prompt 12). Off (404) unless
 * `CRON_HTTP_ENABLED=true`. The bearer secret authenticates it, so there's no origin check; it's
 * rate limited per IP. The job runs as the system, exactly as from a cron trigger.
 */
export function cronRoute(options: Partial<RouteOptions> = {}): (request: Request, context: CronContext) => Promise<Response> {
  return handleRoute<CronContext>({ name: "cron.run", ...options }, async (request, c, context) => {
    if (!c.env.CRON_HTTP_ENABLED) throw new NotFoundError();
    await c.enforceRateLimit(`cron-route:ip:${c.rc.ip ?? "unknown"}`, CRON_ROUTE_RATE_LIMIT);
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
