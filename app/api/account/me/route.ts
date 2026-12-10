import { handleRoute } from "@/server/http/handle-route";
import { accountSummary, readCookie } from "@/server/http/account-summary";
import { CUSTOMER_SESSION_COOKIE } from "@/server/http/customer-cookie";
import { jsonResponse } from "@/server/lib/http";

/**
 * The header's "who is signed in" check: `{ signedIn: false }` or `{ signedIn: true, firstName }`.
 * Reads only the customer cookie, returns nothing else, and is never cached (`private, no-store`).
 */
export const GET = handleRoute({ name: "account.me" }, async (request, c) => {
  await c.enforceRateLimit(`account-me:${c.rc.ip ?? "unknown"}`, { limit: 120, windowSeconds: 60 });
  const raw = readCookie(request.headers.get("cookie"), CUSTOMER_SESSION_COOKIE);
  return jsonResponse(await accountSummary(c, raw));
});
