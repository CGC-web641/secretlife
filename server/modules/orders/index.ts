import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { Outbox } from "@/server/lib/outbox/outbox";
import type { CustomerOrders } from "@/server/modules/customers";
import { CustomerOrdersAdapter } from "./customer-orders.adapter";
import { CustomerOrderQueryService } from "./customer-order-query.service";
import { DrizzleCustomerOrderRepository } from "./infra/drizzle-customer-order.repository";
import { DrizzleCheckoutOrderStore } from "./infra/drizzle-checkout-order.store";
import { DrizzleOrderStockRepository } from "./infra/drizzle-order-stock.repository";
import { DrizzleOrderUploadAccess } from "./infra/drizzle-order-upload-access";
import { DrizzlePaymentOrderStore } from "./infra/drizzle-payment-order.store";
import { DrizzleStaffOrderReader } from "./infra/drizzle-staff-order.reader";
import { DrizzleStaffOrderWriter } from "./infra/drizzle-staff-order.writer";
import { DrizzleOrderMaintenanceRepository } from "./infra/drizzle-order-maintenance.repository";
import { DrizzleReviewPurchaseCheck } from "./infra/drizzle-review-purchase.check";
import type { ReviewLinkSource } from "./maintenance-ports";
import { OrderExportService } from "./order-export.service";
import { OrderFollowUpService } from "./order-follow-up.service";
import { OrderRetentionService } from "./order-retention.service";
import { OrderQueryService } from "./order-query.service";
import { OrderStock, type ProductStock } from "./order-stock";
import { OrderTransitions } from "./order-transitions";
import { OrderWorkflowService } from "./order-workflow.service";
import { ShippingService } from "./shipping.service";
import { NotificationOrderAccess } from "./notification-order-access";
import { ProofOrderAccess } from "./proof-order-access";
import type { CustomerOrderFiles, OrderMediaLinks, OrderMediaRetention, OrderSettingsSource, OrderStaffGuard, ProofDecisionRecorder } from "./staff-ports";

// Orders module: the customer's read side (prompt 03B), the ports checkout, payments and uploads
// use, and the staff workflow (prompt 09).
export { NotificationOrderAccess, type NotificationOrderRecord } from "./notification-order-access";
export { CustomerOrderQueryService } from "./customer-order-query.service";
export { OPEN_STAGES, SHIPPED_GRACE_MS } from "./customer-orders.adapter";
export { allowedNextStages, canTransition, STAGE_TRANSITIONS, stageActorOf, type StageActor, type StageTransition } from "./domain/order-state-machine";
export { OrderExportService } from "./order-export.service";
export { OrderQueryService } from "./order-query.service";
export { OrderTransitions, STALE_ORDER_MESSAGE, type OrderEventEntry, type OrderRef, type StageMove } from "./order-transitions";
export { OrderStock, type ProductStock, type StockPieces } from "./order-stock";
export { ProofOrderAccess, type ProofOrderRecord } from "./proof-order-access";
export { CANCELLED_RETENTION_MS, OrderWorkflowService } from "./order-workflow.service";
export { ShippingService } from "./shipping.service";
export { ADDRESS_REMOVED, type ReviewLinkSource } from "./maintenance-ports";
export { ADDRESS_RETENTION_MS, OrderRetentionService } from "./order-retention.service";
export { BEFORE_PRODUCTION, DEADLINE_DAYS_AHEAD, OrderFollowUpService, REVIEW_REQUEST_DELAY_MS, REVIEW_REQUEST_WINDOW_MS } from "./order-follow-up.service";
export type { OrderStage } from "./ports";
export type { OrderMediaLinks, OrderMediaRetention, OrderSettingsSource, OrderStaffGuard, ProofDecisionRecorder } from "./staff-ports";
export * from "./schemas";

export interface OrdersServices {
  readonly customerOrders: CustomerOrderQueryService;
  /** Staff board, order view and overview. */
  readonly query: OrderQueryService;
  /** Studio stage changes, checklist, cancellation, notes. */
  readonly workflow: OrderWorkflowService;
  readonly shipping: ShippingService;
  readonly export: OrderExportService;
  /** Stage changes for the proofs module (prompt 10). */
  readonly transitions: OrderTransitions;
  /** Implements the customers module's `CustomerOrders` port. */
  readonly forCustomers: CustomerOrders;
  /** Implements the uploads module's `OrderAccess` port. */
  readonly forUploads: DrizzleOrderUploadAccess;
  /** Implements the checkout module's `CheckoutOrderStore` port (order creation). */
  readonly forCheckout: DrizzleCheckoutOrderStore;
  /** Implements the payments module's `PaymentOrderStore` port (conditional payment and stage updates). */
  readonly forPayments: DrizzlePaymentOrderStore;
  /** Implements the payments module's `PaymentOrderStock` port (wall art held by an order). */
  readonly stock: OrderStock;
  /** The proofs module's `ProofOrders` port. */
  readonly forProofs: ProofOrderAccess;
  /** The notifications module's `NotificationOrders` port. */
  readonly forNotifications: NotificationOrderAccess;
  /** Jobs (prompt 12): address retention, review requests and the deadline digest. */
  readonly addressRetention: OrderRetentionService;
  readonly followUp: OrderFollowUpService;
  /** Implements the reviews module's `ReviewPurchases` port ("Verified buyer"). */
  readonly forReviews: DrizzleReviewPurchaseCheck;
}

export interface OrdersModuleDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  /** From the auth module. */
  readonly guard: OrderStaffGuard;
  /** From the uploads module. */
  readonly media: OrderMediaLinks;
  readonly retention: OrderMediaRetention;
  /** From the settings module. */
  readonly settings: OrderSettingsSource;
  /** From the catalog module: wall art quantities. */
  readonly productStock: ProductStock;
  /** From the proofs module. */
  readonly proofs: ProofDecisionRecorder;
  /** From the uploads module: the customer's own order files. */
  readonly files: CustomerOrderFiles;
  /** From the settings module: whether review requests are on. */
  readonly reviewLink: ReviewLinkSource;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createOrdersModule(deps: OrdersModuleDeps): OrdersServices {
  const repository = new DrizzleCustomerOrderRepository();
  const reader = new DrizzleStaffOrderReader();
  const writer = new DrizzleStaffOrderWriter();
  const transitions = new OrderTransitions(extendDeps(deps, { orders: writer }));
  const stock = new OrderStock({ lines: new DrizzleOrderStockRepository(), get products() { return deps.productStock; } });
  const staff = extendDeps(deps, { orders: reader, writes: writer, transitions, stock });
  return {
    customerOrders: new CustomerOrderQueryService(extendDeps(deps, { orders: repository, staffOrders: reader })),
    query: new OrderQueryService(staff),
    workflow: new OrderWorkflowService(staff),
    shipping: new ShippingService(staff),
    export: new OrderExportService(staff),
    transitions,
    forCustomers: new CustomerOrdersAdapter(repository),
    forUploads: new DrizzleOrderUploadAccess(),
    forCheckout: new DrizzleCheckoutOrderStore(),
    forPayments: new DrizzlePaymentOrderStore(),
    stock,
    forProofs: new ProofOrderAccess({ orders: reader, customerOrders: repository, transitions }),
    forNotifications: new NotificationOrderAccess({ orders: reader, get settings() { return deps.settings; } }),
    forReviews: new DrizzleReviewPurchaseCheck(),
    ...maintenanceServices(deps, writer),
  };
}

function maintenanceServices(deps: OrdersModuleDeps, writes: DrizzleStaffOrderWriter): Pick<OrdersServices, "addressRetention" | "followUp"> {
  const base = extendDeps(deps, { maintenance: new DrizzleOrderMaintenanceRepository(), writes });
  return { addressRetention: new OrderRetentionService(base), followUp: new OrderFollowUpService(base) };
}

