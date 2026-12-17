import "server-only";
import { and, count, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { customers, orderItems, orders, refunds } from "@/server/db/schema";
import type { ConversionDto } from "@/shared/schemas/dashboard";
import type { PaymentMethod } from "@/shared/schemas/checkout";
import type { InstantRange } from "../domain/period";
import type { CustomerCounts, DailySalesRow, SalesTotals, TopProductRow } from "../ports";

// Sales figures for the dashboard (prompt 13). Read-only; every query is bounded by the
// `orders_created_at_idx` range scan, then filtered by payment status.

/** Payment statuses that count as revenue. Fully refunded and charged-back orders don't. */
export const REVENUE_STATUSES = ["paid", "partially_refunded"] as const;
/** Every status an order reaches once money arrived (for the card conversion proxy). */
const EVER_PAID = ["paid", "partially_refunded", "refunded", "charged_back"] as const;

const inRange = (range: InstantRange) => and(gte(orders.createdAt, range.from), lt(orders.createdAt, range.to));
const revenueOrders = (range: InstantRange) => and(inRange(range), inArray(orders.paymentStatus, [...REVENUE_STATUSES]));

/** Succeeded refunds of the outer order row. */
const refundedOf = sql<number>`coalesce((select sum(${refunds.amountCents}) from ${refunds} where ${refunds.orderId} = ${orders.id} and ${refunds.status} = 'succeeded'), 0)`;
/** The Colombo calendar date of the order (UTC+05:30, no daylight saving). */
const colomboDay = sql<string>`to_char((${orders.createdAt} at time zone 'UTC') + interval '330 minutes', 'YYYY-MM-DD')`;

const int = (value: unknown): number => Number(value ?? 0);

export async function salesTotals(db: DbOrTx, range: InstantRange): Promise<SalesTotals> {
  const [row] = await db
    .select({
      gross: sql<string>`coalesce(sum(${orders.totalCents}), 0)`,
      refunded: sql<string>`coalesce(sum(${refundedOf}), 0)`,
      paid: count(),
    })
    .from(orders)
    .where(revenueOrders(range));
  return { grossCents: int(row?.gross), refundCents: int(row?.refunded), paidOrders: int(row?.paid) };
}

export async function dailySales(db: DbOrTx, range: InstantRange): Promise<DailySalesRow[]> {
  const rows = await db
    .select({ date: colomboDay, cents: sql<string>`sum(${orders.totalCents} - ${refundedOf})` })
    .from(orders)
    .where(revenueOrders(range))
    .groupBy(colomboDay);
  return rows.map((r) => ({ date: r.date, cents: int(r.cents) }));
}

export async function topProducts(db: DbOrTx, range: InstantRange, limit: number): Promise<TopProductRow[]> {
  const quantity = sql<string>`sum(${orderItems.qty})`;
  const rows = await db
    .select({
      productId: orderItems.productId,
      name: sql<string>`max(${orderItems.productName})`,
      quantity,
      revenue: sql<string>`sum(${orderItems.unitPriceCents} * ${orderItems.qty})`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(revenueOrders(range))
    .groupBy(orderItems.productId)
    .orderBy(desc(quantity), sql`max(${orderItems.productName})`)
    .limit(limit);
  return rows.map((r) => ({ productId: r.productId, name: r.name, quantity: int(r.quantity), revenueCents: int(r.revenue) }));
}

export async function paymentMix(db: DbOrTx, range: InstantRange): Promise<{ method: PaymentMethod; orders: number }[]> {
  const rows = await db.select({ method: orders.paymentMethod, orders: count() }).from(orders).where(revenueOrders(range)).groupBy(orders.paymentMethod);
  return rows.map((r) => ({ method: r.method, orders: int(r.orders) }));
}

export async function conversion(db: DbOrTx, range: InstantRange): Promise<ConversionDto> {
  const [row] = await db
    .select({
      cardCreated: sql<string>`count(*) filter (where ${orders.paymentMethod} = 'card')`,
      cardPaid: sql<string>`count(*) filter (where ${orders.paymentMethod} = 'card' and ${inArray(orders.paymentStatus, [...EVER_PAID])})`,
      expired: sql<string>`count(*) filter (where ${orders.paymentStatus} = 'expired')`,
    })
    .from(orders)
    .where(inRange(range));
  return { cardCreated: int(row?.cardCreated), cardPaid: int(row?.cardPaid), expired: int(row?.expired) };
}

export async function customerCounts(db: DbOrTx, range: InstantRange): Promise<CustomerCounts> {
  const [signups] = await db
    .select({ signups: count(), verified: sql<string>`count(${customers.emailVerifiedAt})` })
    .from(customers)
    .where(and(gte(customers.createdAt, range.from), lt(customers.createdAt, range.to)));
  const perCustomer = db
    .select({ n: count().as("n") })
    .from(orders)
    .where(inArray(orders.paymentStatus, [...EVER_PAID]))
    .groupBy(orders.customerId)
    .as("per_customer");
  const [repeat] = await db
    .select({ paying: count(), repeat: sql<string>`count(*) filter (where ${perCustomer.n} >= 2)` })
    .from(perCustomer);
  return { signups: int(signups?.signups), verified: int(signups?.verified), payingCustomers: int(repeat?.paying), repeatCustomers: int(repeat?.repeat) };
}
