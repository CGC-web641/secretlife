import "server-only";
import { handleRoute, type RouteOptions } from "./handle-route";
import { INVALIDATES_DASHBOARD } from "@/shared/schemas/dashboard";
import { flushOutboxSoon } from "./outbox-flush";

/** Largest notify body accepted (PayHere's is well under 2 KB). */
export const NOTIFY_MAX_BYTES = 16 * 1024;
const FORM_TYPE = "application/x-www-form-urlencoded";
const HEADERS = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };

/** A fixed body: the response never echoes anything from the request. */
const reply = (status: number, body: string): Response => new Response(body, { status, headers: HEADERS });

/** The form body, or null when it isn't form-encoded. "too_large" past the limit (on the bytes actually read). */
async function readForm(request: Request): Promise<URLSearchParams | null | "too_large"> {
  if (Number(request.headers.get("content-length") ?? "0") > NOTIFY_MAX_BYTES) return "too_large";
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > NOTIFY_MAX_BYTES) return "too_large";
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== FORM_TYPE) return null;
  return new URLSearchParams(new TextDecoder().decode(buffer));
}

/**
 * `POST /api/payhere/notify` (R2, §7): PayHere's server-to-server callback. No session and no
 * origin check: the merchant id and `md5sig` authenticate it. Malformed, forged or duplicate
 * notifies get 200 with no change (PayHere stops retrying); only an infrastructure failure gets
 * 500, so PayHere retries and the event is processed once the database is back.
 */
export function payhereNotifyRoute(options: Partial<RouteOptions> = {}): (request: Request, context: unknown) => Promise<Response> {
  return handleRoute({ name: "payhere.notify", edge: "exempt", ...options }, async (request, c) => {
    const form = await readForm(request);
    if (form === "too_large") return reply(413, "Too large");
    if (form === null) {
      c.ports.log.warn("payhere.notify", { outcome: "malformed" });
      return reply(200, "OK");
    }
    await c.payments.notify.handle({ ...c.rc, actor: { type: "payhere" } }, form);
    flushOutboxSoon(); // "payment received" emails go out within seconds
    c.ports.cache.invalidate({ tags: INVALIDATES_DASHBOARD, paths: [] }); // revenue and pipeline changed
    return reply(200, "OK");
  });
}

/** Only POST is allowed: every other method gets 405 with `Allow: POST`. */
export function notifyMethodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
}
