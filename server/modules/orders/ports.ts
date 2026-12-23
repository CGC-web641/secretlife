import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { Cursor } from "@/server/lib/pagination";

export type OrderStage = "awaiting_payment" | "new" | "designing" | "proof_sent" | "production" | "ready_to_ship" | "shipped" | "cancelled";

export interface CustomerOrderRow {
  readonly id: string;
  readonly number: string;
  readonly stage: OrderStage;
  readonly paymentMethod: "card" | "bank";
  readonly paymentStatus: string;
  readonly subtotalCents: number;
  readonly addonsCents: number;
  readonly shippingCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly contactName: string;
  readonly phone: string;
  readonly address: string;
  readonly apartment: string | null;
  readonly city: string;
  readonly district: string;
  readonly postalCode: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OrderItemRow {
  readonly productName: string;
  readonly sizeLabel: string;
  readonly colourName: string | null;
  /** Null when the product offered no frame types (and on older orders). */
  readonly frameTypeName: string | null;
  readonly qty: number;
  readonly unitPriceCents: number;
  readonly personalisation: Readonly<Record<string, string>>;
}

export interface OrderEventRow {
  readonly type: string;
  readonly createdAt: Date;
}

/**
 * Read side of orders for the customer's account (prompt 03B). Every query is scoped to the
 * customer id from the session; the orders module (prompts 04+) owns the write side.
 */
export interface CustomerOrderRepository {
  /** Newest first, `limit + 1` rows from after `cursor`. */
  listForCustomer(db: DbOrTx, customerId: CustomerId, cursor: Cursor | null, limit: number): Promise<CustomerOrderRow[]>;
  /** null when the number doesn't exist or belongs to someone else (callers can't tell which). */
  findByNumberForCustomer(db: DbOrTx, customerId: CustomerId, number: string): Promise<CustomerOrderRow | null>;
  itemsFor(db: DbOrTx, orderIds: readonly string[]): Promise<Map<string, OrderItemRow[]>>;
  eventsFor(db: DbOrTx, orderId: string): Promise<OrderEventRow[]>;
  /** Orders in these stages, or shipped since `shippedSince`. */
  countOpen(db: DbOrTx, customerId: CustomerId, stages: readonly OrderStage[], shippedSince: Date): Promise<number>;
  anonymiseForCustomer(tx: Tx, customerId: CustomerId, now: Date): Promise<void>;
}
