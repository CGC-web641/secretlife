import "server-only";
import { handleRoute, type RouteOptions } from "./handle-route";

/** Browsers send one report or a small batch; anything bigger is not a real report. */
export const CSP_REPORT_MAX_BYTES = 8 * 1024;
const ACCEPTED_TYPES = new Set(["application/reports+json", "application/csp-report", "application/json"]);
const NO_STORE = { "Cache-Control": "no-store" };

const empty = (status: number): Response => new Response(null, { status, headers: NO_STORE });

/** The body as JSON, or a status to answer with: 413 when too large, 400 when not JSON. */
async function readReportBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length") ?? "0") > CSP_REPORT_MAX_BYTES) return empty(413);
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > CSP_REPORT_MAX_BYTES) return empty(413);
  try {
    return JSON.parse(new TextDecoder().decode(buffer)) as unknown;
  } catch {
    return empty(400);
  }
}

/**
 * `POST /api/csp-report` (SEC-3.3): CSP violation reports from browsers, in the Reporting API
 * format (`application/reports+json`) or the legacy `report-uri` one. Anonymous by nature (browsers
 * send no cookies or origin we could check), so it has its own edge budget (`report`, 30/min per IP),
 * an 8 KiB body cap, and stores only cleaned, deduplicated directive/URL pairs. 204 on success.
 */
export function cspReportRoute(options: Partial<RouteOptions> = {}): (request: Request, context: unknown) => Promise<Response> {
  return handleRoute({ name: "csp.report", edge: "report", ...options }, async (request, c) => {
    const contentType = (request.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!ACCEPTED_TYPES.has(contentType)) return empty(415);
    const body = await readReportBody(request);
    if (body instanceof Response) return body;
    await c.security.cspReports.receive(contentType, body);
    return empty(204);
  });
}

/** Only POST is allowed. */
export function cspReportMethodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST", ...NO_STORE } });
}
