import "server-only";
import type { CachePolicy } from "@/server/adapters/cache/types";
import type { DbOrTx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { PaymentMethod } from "@/shared/schemas/checkout";
import type { ConversionDto } from "@/shared/schemas/dashboard";
import type { OrderStage } from "@/shared/schemas/orders";
import type { InstantRange } from "./domain/period";

/** Paid orders in a period: gross order totals, refunds that went through, and how many. */
export interface SalesTotals {
  readonly grossCents: number;
  readonly refundCents: number;
  readonly paidOrders: number;
}

export interface DailySalesRow {
  /** Colombo date, YYYY-MM-DD. */
  readonly date: string;
  readonly cents: number;
}

export interface TopProductRow {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  readonly revenueCents: number;
}

export interface CustomerCounts {
  readonly signups: number;
  readonly verified: number;
  /** Customers with at least one paid order, and with two or more (all time). */
  readonly payingCustomers: number;
  readonly repeatCustomers: number;
}

export interface DeadlineRow {
  readonly orderId: string;
  readonly number: string;
  readonly customerName: string;
  readonly occasion: string | null;
  readonly stage: OrderStage;
  readonly neededBy: string;
}

export interface UploadRow {
  readonly orderId: string;
  readonly number: string;
  readonly stage: OrderStage;
  readonly slot: number;
  readonly uploadId: string;
}

/**
 * The dashboard's read-only queries (architecture §10: one dedicated read model). Revenue counts
 * only orders whose payment status is `paid` or `partially_refunded`, minus succeeded refunds;
 * periods are matched on the order's creation time.
 */
export interface DashboardQueries {
  salesTotals(db: DbOrTx, range: InstantRange): Promise<SalesTotals>;
  /** Net sales per Colombo day; days without sales are left out. */
  dailySales(db: DbOrTx, range: InstantRange): Promise<DailySalesRow[]>;
  topProducts(db: DbOrTx, range: InstantRange, limit: number): Promise<TopProductRow[]>;
  /** Paid orders per payment method. */
  paymentMix(db: DbOrTx, range: InstantRange): Promise<{ readonly method: PaymentMethod; readonly orders: number }[]>;
  conversion(db: DbOrTx, range: InstantRange): Promise<ConversionDto>;
  customerCounts(db: DbOrTx, range: InstantRange): Promise<CustomerCounts>;
  stageCounts(db: DbOrTx): Promise<Partial<Record<OrderStage, number>>>;
  shippedCount(db: DbOrTx, range: InstantRange): Promise<number>;
  /** Studio orders (new → production) needed by `until` (late ones included), soonest first. */
  deadlines(db: DbOrTx, until: string, limit: number): Promise<DeadlineRow[]>;
  /** Photos of the newest orders waiting for design (stage new or designing). */
  latestUploads(db: DbOrTx, limit: number): Promise<UploadRow[]>;
}

/** Short-lived thumbnail links. The uploads module's proof-media service satisfies it. */
export interface OrderThumbnails {
  signOrderFile(input: { readonly uploadId: string; readonly orderId: string; readonly variant: "thumb" }): Promise<string | null>;
}

/** Staff role check. The auth module's guard satisfies it. */
export interface DashboardGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<{ readonly role: AdminRole }>;
}

export type { CachePolicy };
