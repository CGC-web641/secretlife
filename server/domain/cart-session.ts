import "server-only";

/**
 * The visitor's anonymous cart session (the signed `__Host-sl_cart` cookie). The HTTP edge reads
 * the cookie and sets it when `ensure` created a new id; services receive it like a
 * `RequestContext`, so neither side depends on the other.
 */
export interface CartSession {
  /** The verified cart id from the cookie, or null. */
  readonly id: string | null;
  /** The cart id, creating one when there is none. */
  ensure(): string;
}

/** For callers with no cart (staff routes, jobs). `ensure` throws: it is a programming error. */
export const NO_CART: CartSession = {
  id: null,
  ensure: () => {
    throw new Error("No cart session is available here");
  },
};
