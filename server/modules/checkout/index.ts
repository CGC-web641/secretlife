import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { HumanVerifier } from "@/server/adapters/human-check/types";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { Logger } from "@/server/lib/logger";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { CartValidationService } from "./cart-validation.service";
import { CreateOrderService } from "./create-order.service";
import { BankTransferHandler, CardPaymentHandler, CashOnDeliveryHandler, PaymentMethodRegistry } from "./domain/payment-methods";
import { OrderStatusService } from "./order-status.service";
import type {
  CardPaymentStarter,
  CheckoutAddressBook,
  CheckoutCatalog,
  CheckoutCustomers,
  CheckoutOrderStore,
  CheckoutPhotos,
  CheckoutQuotes,
  CheckoutSettingsSource,
} from "./ports";

// Public surface of the checkout module (prompt 07). Other code imports only from here.
export { CHECKOUT_RATE_LIMITS, CreateOrderService } from "./create-order.service";
export { CartValidationService, VALIDATE_CART_RATE_LIMIT } from "./cart-validation.service";
export { ORDER_STATUS_RATE_LIMIT, OrderStatusService } from "./order-status.service";
export { PendingCardPaymentStarter } from "./domain/payment-methods";
export type * from "./ports";

export interface CheckoutServices {
  readonly orders: CreateOrderService;
  readonly cart: CartValidationService;
  readonly status: OrderStatusService;
}

export interface CheckoutModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly rateLimiter: RateLimiter;
  readonly human: HumanVerifier;
  /** From the customers module. */
  readonly guard: {
    requireCustomer(rc: RequestContext): { readonly id: string };
    requireVerifiedCustomer(rc: RequestContext): { readonly id: string };
  };
  readonly customers: CheckoutCustomers;
  readonly addressBook: CheckoutAddressBook;
  /** From the orders module. */
  readonly orders: CheckoutOrderStore;
  /** From the catalog module. */
  readonly catalog: CheckoutCatalog;
  /** From the settings module. */
  readonly settings: CheckoutSettingsSource;
  /** From the pricing module. */
  readonly quotes: CheckoutQuotes;
  /** From the uploads module. */
  readonly photos: CheckoutPhotos;
  /** From the payments module (a stub until prompt 08). */
  readonly cardPayments: CardPaymentStarter;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createCheckoutModule(deps: CheckoutModuleDeps): CheckoutServices {
  const methods = new PaymentMethodRegistry([
    new CardPaymentHandler({
      startCardPayment: (tx, rc, order) => deps.cardPayments.startCardPayment(tx, rc, order),
      resumeCardPayment: (db, order) => deps.cardPayments.resumeCardPayment(db, order),
    }),
    new CashOnDeliveryHandler(),
    new BankTransferHandler(),
  ]);
  return {
    orders: new CreateOrderService(extendDeps(deps, { methods })),
    cart: new CartValidationService(deps),
    status: new OrderStatusService(deps),
  };
}
