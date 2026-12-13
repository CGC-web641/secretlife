import "server-only";
import type { DbOrTx } from "@/server/db/client";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { CustomerOrders } from "@/server/modules/customers";
import { CustomerOrdersAdapter } from "./customer-orders.adapter";
import { CustomerOrderQueryService } from "./customer-order-query.service";
import { DrizzleCustomerOrderRepository } from "./infra/drizzle-customer-order.repository";
import { DrizzleCheckoutOrderStore } from "./infra/drizzle-checkout-order.store";
import { DrizzleOrderUploadAccess } from "./infra/drizzle-order-upload-access";
import { DrizzlePaymentOrderStore } from "./infra/drizzle-payment-order.store";

// Orders module, customer read side only (prompt 03B). Checkout, the studio workflow, proofs and
// payments (prompts 04+) add their services here.
export { CustomerOrderQueryService } from "./customer-order-query.service";
export { OPEN_STAGES, SHIPPED_GRACE_MS } from "./customer-orders.adapter";
export type { OrderStage } from "./ports";
export * from "./schemas";

export interface OrdersServices {
  readonly customerOrders: CustomerOrderQueryService;
  /** Implements the customers module's `CustomerOrders` port. */
  readonly forCustomers: CustomerOrders;
  /** Implements the uploads module's `OrderAccess` port. */
  readonly forUploads: DrizzleOrderUploadAccess;
  /** Implements the checkout module's `CheckoutOrderStore` port (order creation). */
  readonly forCheckout: DrizzleCheckoutOrderStore;
  /** Implements the payments module's `PaymentOrderStore` port (conditional payment and stage updates). */
  readonly forPayments: DrizzlePaymentOrderStore;
}

/** Wiring for the composition root. */
export function createOrdersModule(deps: { readonly db: DbOrTx }): OrdersServices {
  const repository = new DrizzleCustomerOrderRepository();
  return {
    customerOrders: new CustomerOrderQueryService(extendDeps(deps, { orders: repository })),
    forCustomers: new CustomerOrdersAdapter(repository),
    forUploads: new DrizzleOrderUploadAccess(),
    forCheckout: new DrizzleCheckoutOrderStore(),
    forPayments: new DrizzlePaymentOrderStore(),
  };
}
