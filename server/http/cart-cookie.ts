import "server-only";
import { timingSafeEqual } from "@/server/lib/crypto";
import type { Hmac } from "@/server/lib/hmac";
import type { CartSession } from "@/server/domain/cart-session";

/** The one thing the cookie needs from the Random port. */
interface TokenSource {
  token(bytes: number): string;
}

/**
 * The anonymous cart session (prompt 06): a random id plus its HMAC, so photos uploaded before
 * sign-in stay tied to this browser. HttpOnly; Lax so it survives coming back from links.
 */
export const CART_COOKIE = "__Host-sl_cart";
export const CART_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 } as const;

const CART_ID_BYTES = 16;
const signatureFor = (hmac: Hmac, id: string): Promise<string> => hmac.hex(`cart:${id}`);

/** A cart session that can tell the route whether it created a new cart (and its cookie value). */
export interface HttpCartSession extends CartSession {
  /** The cookie to set, when `ensure` created a cart during this request. */
  newCookie(): Promise<string | null>;
}

/** Reads the cookie; a missing, malformed or forged value counts as no cart. */
export async function readCartSession(raw: string | undefined, deps: { readonly hmac: Hmac; readonly random: TokenSource }): Promise<HttpCartSession> {
  const verified = raw ? await verify(raw, deps.hmac) : null;
  let created: string | null = null;
  return {
    id: verified,
    ensure: () => verified ?? (created ??= deps.random.token(CART_ID_BYTES)),
    newCookie: async () => (created ? `${created}.${await signatureFor(deps.hmac, created)}` : null),
  };
}

async function verify(raw: string, hmac: Hmac): Promise<string | null> {
  const [id, signature, extra] = raw.split(".");
  if (!id || !signature || extra !== undefined || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) return null;
  return timingSafeEqual(await signatureFor(hmac, id), signature) ? id : null;
}

/** `Set-Cookie` value with the cart cookie's attributes. */
export function serializeCartCookie(value: string): string {
  return `${CART_COOKIE}=${value}; Path=/; Max-Age=${CART_COOKIE_OPTIONS.maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
