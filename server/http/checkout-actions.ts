import "server-only";
import { CreateOrderInput, ValidateCartInput, type CartValidationDto, type CreateOrderResultDto } from "@/shared/schemas/checkout";
import { INVALIDATES_ORDER_STOCK } from "@/shared/schemas/dashboard";
import type { ActionDefinition } from "./action";
import { readCartSession } from "./cart-cookie";

/** Up to 50 lines with 12 photo ids each fit comfortably. */
export const CREATE_ORDER_MAX_BYTES = 64 * 1024;

/** The cart cookie as the action sees it (Next's cookie jar in production, a stub in tests). */
export interface CartCookieAccess {
  get(): string | undefined;
  clear(): void;
}

/**
 * `createOrder` (prompt 07): same-origin, 64 KiB, strict schema, customer session. The service
 * checks the verified email, rate limits and everything else. The cart cookie is cleared once
 * the order exists (its photos now belong to the order).
 */
export function createOrderAction(cart: CartCookieAccess): ActionDefinition<typeof CreateOrderInput, CreateOrderResultDto> {
  return {
    name: "checkout.createOrder", edge: "write", invalidates: INVALIDATES_ORDER_STOCK, notifies: true,
    schema: CreateOrderInput,
    auth: "customer",
    maxBytes: CREATE_ORDER_MAX_BYTES,
    handler: async ({ container, rc }, input) => {
      const session = await readCartSession(cart.get(), { hmac: container.ports.hmac, random: container.ports.random });
      const result = await container.checkout.orders.createOrder(rc, input, session);
      cart.clear();
      return result;
    },
  };
}

/** `validateCart` (step 1 "Continue"): customer session; the service rate-limits. */
export const validateCartAction: ActionDefinition<typeof ValidateCartInput, CartValidationDto> = {
  name: "checkout.validateCart",
  schema: ValidateCartInput,
  auth: "customer",
  maxBytes: CREATE_ORDER_MAX_BYTES,
  handler: ({ container, rc }, input) => container.checkout.cart.validateCart(rc, input),
};
