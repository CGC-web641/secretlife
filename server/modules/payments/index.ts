import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { PayHereClient } from "@/server/adapters/payhere/types";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { Logger } from "@/server/lib/logger";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { CardPaymentService } from "./card-payment.service";
import { DrizzlePaymentRepository } from "./infra/drizzle-payment.repository";
import { PaymentJournal } from "./journal";
import { PayHereNotifyHandler } from "./notify";
import { OfflinePaymentService } from "./offline-payment.service";
import type { PaymentCustomerGuard, PaymentOrderStock, PaymentOrderStore, PaymentStaffGuard, PayHereConfig, SlipUploads } from "./ports";
import { CustomerRefundsService } from "./customer-refunds.service";
import { PaymentExpiryService } from "./expiry.service";
import { ReconciliationService } from "./reconciliation.service";
import { SettlementService } from "./settlement.service";
import { RefundService } from "./refund.service";
import { RetrievalService } from "./retrieval.service";
import { VerifiedPaymentService } from "./verified-payment.service";

// Public surface of the payments module (prompt 08). Other code imports only from here.
export { CardPaymentService, RETRY_RATE_LIMIT, type CardOrder, type PayHereForm } from "./card-payment.service";
export { PayHereNotifyHandler, REJECTED_NOTIFY_RATE_LIMIT, type NotifyOutcome } from "./notify";
export { OfflinePaymentService, SLIP_RATE_LIMIT } from "./offline-payment.service";
export { CustomerRefundsService, type CustomerRefundsDto } from "./customer-refunds.service";
export { RefundService } from "./refund.service";
export { RetrievalService } from "./retrieval.service";
export { PaymentExpiryService, type ExpiryResult } from "./expiry.service";
export { RECONCILE_MAX_AGE_MS, RECONCILE_MIN_AGE_MS, ReconciliationService, type ReconcileBatch, type ReconcileStats } from "./reconciliation.service";
export { SETTLEMENT_MAX_LINES, SettlementService, type SettlementSummary } from "./settlement.service";
export { VerifiedPaymentService, type PaymentReport, type ReportOutcome } from "./verified-payment.service";
export { checkoutHash, formatAmount, verifyNotifySig } from "./payhere";
export type { AttemptStatus, Change, OrderStage, PaymentStatus } from "./state";
export type { PaymentMethod } from "@/shared/schemas/checkout";
export type * from "./ports";

/** PayHere's hosted checkout, per mode (Checkout API). The live URL must include "www". */
export const PAYHERE_CHECKOUT_URL = { sandbox: "https://sandbox.payhere.lk/pay/checkout", live: "https://www.payhere.lk/pay/checkout" } as const;

export interface PaymentsServices {
  /** Card start/resume (the checkout module's `CardPaymentStarter`) and customer retries. */
  readonly card: CardPaymentService;
  readonly notify: PayHereNotifyHandler;
  readonly verified: VerifiedPaymentService;
  readonly retrieval: RetrievalService;
  readonly offline: OfflinePaymentService;
  /** Customers: refunds on their own order. */
  readonly customerRefunds: CustomerRefundsService;
  readonly refunds: RefundService;
  /** Jobs (prompt 12): unpaid-order expiry, reconciliation of pending attempts, the weekly summary. */
  readonly expiry: PaymentExpiryService;
  readonly reconciliation: ReconciliationService;
  readonly settlement: SettlementService;
}

export interface PaymentsModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly rateLimiter: RateLimiter;
  readonly payhere: PayHereClient;
  /** Merchant settings; read on first use (throws when PayHere isn't configured). */
  readonly config: PayHereConfig;
  /** From the orders module. */
  readonly orders: PaymentOrderStore;
  /** From the orders module: the wall art its orders hold. */
  readonly stock: PaymentOrderStock;
  /** From the uploads module. */
  readonly slips: SlipUploads;
  /** From the auth module. */
  readonly staff: PaymentStaffGuard;
  /** From the customers module. */
  readonly customers: PaymentCustomerGuard;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createPaymentsModule(deps: PaymentsModuleDeps): PaymentsServices {
  const payments = new DrizzlePaymentRepository();
  const journal = new PaymentJournal(deps);
  const base = extendDeps(deps, { payments, journal });
  const verified = new VerifiedPaymentService(base);
  const retrieval = new RetrievalService(extendDeps(base, { verified }));
  return {
    card: new CardPaymentService(extendDeps(base, { guard: deps.customers })),
    notify: new PayHereNotifyHandler(extendDeps(base, { verified })),
    verified,
    retrieval,
    offline: new OfflinePaymentService(base),
    customerRefunds: new CustomerRefundsService(base),
    refunds: new RefundService(base),
    expiry: new PaymentExpiryService(base),
    reconciliation: new ReconciliationService(extendDeps(base, { retrieval })),
    settlement: new SettlementService(base),
  };
}
