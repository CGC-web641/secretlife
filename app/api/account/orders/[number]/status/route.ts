import { methodNotAllowed, orderStatusRoute } from "@/server/http/order-status-route";

// @guard: customer session; the order must be the caller's (OrderStatusService.getStatus)
/** Payment status polling for the checkout return page (customer session; see the handler). */
export const GET = orderStatusRoute();
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
