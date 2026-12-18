import "server-only";
import { ANONYMOUS } from "@/server/domain/request-context";
import { jsonResponse } from "@/server/lib/http";
import { readCookie } from "./account-summary";
import { CUSTOMER_SESSION_COOKIE } from "./customer-cookie";
import { handleRoute, type RouteOptions } from "./handle-route";

type Context = { readonly params: Promise<{ readonly number: string }> };

/**
 * `GET /api/account/orders/[number]/status` (prompt 07): `{ paymentStatus, stage }` for the
 * signed-in owner of the order, `private, no-store`. Someone else's order, or no session, never
 * learns whether the number exists. 60 a minute per IP.
 */
export function orderStatusRoute(options: Partial<RouteOptions> = {}): (request: Request, context: Context) => Promise<Response> {
  return handleRoute<Context>({ name: "orders.status", edge: "api", ...options }, async (request, c, context) => {
    const raw = readCookie(request.headers.get("cookie"), CUSTOMER_SESSION_COOKIE);
    const actor = raw ? (await c.customers.sessions.resolve(raw)).actor : ANONYMOUS;
    const { number } = await context.params;
    const data = await c.checkout.status.getStatus({ ...c.rc, actor }, number);
    return jsonResponse({ data });
  });
}

/** Only GET is allowed: every other method gets 405 with `Allow: GET`. */
export function methodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { Allow: "GET", "Cache-Control": "private, no-store" } });
}
