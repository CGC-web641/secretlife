/**
 * Delivery pricing the cart drawer shows before the customer reaches checkout, in integer cents (LKR).
 * Checkout itself reads the live values from the store options service; these mirror its defaults.
 * TODO(prompt-06): pass the store options into the cart provider so the drawer stops relying on these copies.
 */
export const FREE_DELIVERY = 1_200_000;
export const DELIVERY_FEE = 40_000;
