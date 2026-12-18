import { handleRoute } from "@/server/http/handle-route";
import { accountSummary, readCookie } from "@/server/http/account-summary";
import { CUSTOMER_SESSION_COOKIE } from "@/server/http/customer-cookie";
import { jsonResponse } from "@/server/lib/http";

// @public: says only whether a customer is signed in (and the first name), from the customer cookie
/**
 * The header's "who is signed in" check: `{ signedIn: false }` or `{ signedIn: true, firstName }`.
 * Reads only the customer cookie, returns nothing else, and is never cached (`private, no-store`).
 */
export const GET = handleRoute({ name: "account.me", edge: "api" }, async (request, c) => {
  const raw = readCookie(request.headers.get("cookie"), CUSTOMER_SESSION_COOKIE);
  return jsonResponse(await accountSummary(c, raw));
});
