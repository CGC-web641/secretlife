// How long customers' photos are kept (ADR 0027). The privacy notice quotes these numbers, so
// changing one means publishing a new privacy version (shared/legal/terms-versions.ts).

/** The saved cart, and its photos on our servers, after the cart's last change. */
export const CART_DAYS = 7;
/** Photos and proofs after an order ships: the longest the owner may choose, and the default. */
export const ORDER_PHOTO_DAYS = 15;
/** Photos and proofs of a cancelled order. */
export const CANCELLED_PHOTO_DAYS = 7;
