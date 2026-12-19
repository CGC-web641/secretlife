import "server-only";
import type { Container } from "@/server/container";
import { ANONYMOUS, type Actor } from "@/server/domain/request-context";
import { assertSameOrigin, jsonResponse, readJsonBody } from "@/server/lib/http";
import { NO_CART } from "@/server/domain/cart-session";
import { readCookie } from "./account-summary";
import { ADMIN_SESSION_COOKIE } from "./admin-cookie";
import { CART_COOKIE, readCartSession, serializeCartCookie, type HttpCartSession } from "./cart-cookie";
import { CUSTOMER_SESSION_COOKIE } from "./customer-cookie";
import { handleRoute, type RouteOptions } from "./handle-route";

/** Sign and complete bodies are a few small fields; file bytes never pass through us. */
export const UPLOAD_BODY_LIMIT = 4 * 1024;

/**
 * `store`: the storefront (customer cookie and cart cookie). `staff`: the admin panel (staff
 * cookie only). Each realm reads only its own cookies, so identities never mix.
 */
export type UploadRealm = "store" | "staff";
export type UploadOperation = "sign" | "complete";

async function actorFor(realm: UploadRealm, c: Container, cookies: string | null): Promise<Actor> {
  const raw = readCookie(cookies, realm === "store" ? CUSTOMER_SESSION_COOKIE : ADMIN_SESSION_COOKIE);
  if (!raw) return ANONYMOUS;
  return realm === "store" ? (await c.customers.sessions.resolve(raw)).actor : (await c.auth.sessions.resolve(raw)).actor;
}

async function cartFor(realm: UploadRealm, c: Container, cookies: string | null): Promise<HttpCartSession> {
  if (realm === "staff") return { ...NO_CART, newCookie: async () => null };
  return readCartSession(readCookie(cookies, CART_COOKIE), { hmac: c.ports.hmac, random: c.ports.random });
}

/**
 * `POST /api/uploads/{sign,complete}` and `POST /api/admin/uploads/{sign,complete}` (prompt 06):
 * same-origin check, 4 KiB JSON body, actor from the realm's cookie, the uploads service (strict
 * schema, authorization, rate limits), `{ data }` with `Cache-Control: private, no-store`. Sets the
 * cart cookie when a photo upload created the cart.
 */
export function uploadRoute(realm: UploadRealm, operation: UploadOperation, options: Partial<RouteOptions> = {}): (request: Request, context: unknown) => Promise<Response> {
  return handleRoute({ name: `uploads.${realm}.${operation}`, edge: operation === "sign" ? "write" : "api", ...options }, async (request, c) => {
    assertSameOrigin(request, c.env.APP_URL);
    const body = await readJsonBody(request, UPLOAD_BODY_LIMIT);
    const cookies = request.headers.get("cookie");
    const rc = { ...c.rc, actor: await actorFor(realm, c, cookies) };
    const cart = await cartFor(realm, c, cookies);
    const data = operation === "sign" ? await c.uploads.requests.requestUpload(rc, body, cart) : await c.uploads.completion.completeUpload(rc, body, cart);
    const response = jsonResponse({ data });
    const cookie = await cart.newCookie();
    if (cookie) response.headers.append("Set-Cookie", serializeCartCookie(cookie));
    return response;
  });
}

/** Two lists of at most 200 ids. */
const CART_PHOTOS_BODY_LIMIT = 20 * 1024;

/** `POST /api/uploads/cart`: same checks as the upload routes; a visitor without a cart cookie changes nothing. */
export function cartPhotosRoute(options: Partial<RouteOptions> = {}): (request: Request, context: unknown) => Promise<Response> {
  return handleRoute({ name: "uploads.store.cart", edge: "api", ...options }, async (request, c) => {
    assertSameOrigin(request, c.env.APP_URL);
    const body = await readJsonBody(request, CART_PHOTOS_BODY_LIMIT);
    const cart = await cartFor("store", c, request.headers.get("cookie"));
    return jsonResponse({ data: await c.uploads.cartPhotos.update({ ...c.rc, actor: ANONYMOUS }, body, cart) });
  });
}
