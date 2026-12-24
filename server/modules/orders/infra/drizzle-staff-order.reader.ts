import "server-only";
import { and, asc, count, eq, gte, inArray, isNotNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { orderAddOns, orderEvents, orderItemPhotos, orderItems, orders, productionChecks, shipments } from "@/server/db/schema";
import type { OrderStage, ProductionStep } from "@/shared/schemas/orders";
import { escapeLike, type OrderSearch } from "../domain/order-search";
import type { OrderEventRecord, OrderListFilter, StaffOrderItemRecord, StaffOrderReader, StaffOrderRecord } from "../staff-ports";

const itemCount = sql<number>`(select coalesce(sum(${orderItems.qty}), 0)::int from ${orderItems} where ${orderItems.orderId} = ${orders.id})`;
const photoCount = sql<number>`(select count(*)::int from ${orderItemPhotos} join ${orderItems} on ${orderItems.id} = ${orderItemPhotos.orderItemId} where ${orderItems.orderId} = ${orders.id})`;
const wallArtOnly = sql<boolean>`(select coalesce(bool_and(${orderItems.kind} = 'wall_art'), false) from ${orderItems} where ${orderItems.orderId} = ${orders.id})`;

const columns = {
  id: orders.id, number: orders.number, customerId: orders.customerId, stage: orders.stage, paymentMethod: orders.paymentMethod,
  paymentStatus: orders.paymentStatus, subtotalCents: orders.subtotalCents, addonsCents: orders.addonsCents,
  shippingCents: orders.shippingCents, discountCents: orders.discountCents, totalCents: orders.totalCents,
  contactName: orders.contactName, contactEmail: orders.contactEmail, phone: orders.phone, address: orders.address,
  apartment: orders.apartment, city: orders.city, district: orders.district, postalCode: orders.postalCode,
  occasion: orders.occasion, neededBy: orders.neededBy, giftMessage: orders.giftMessage, proofChannel: orders.proofChannel,
  cancelledReason: orders.cancelledReason, needsReview: orders.needsReview, createdAt: orders.createdAt,
  shippedAt: shipments.shippedAt, itemCount, photoCount, wallArtOnly,
};

const ORDER_BY = [sql`${orders.neededBy} asc nulls last`, asc(orders.createdAt), asc(orders.id)];

function searchWhere(search: OrderSearch | null): SQL | undefined {
  if (!search) return undefined;
  const like = `%${escapeLike(search.text)}%`;
  const matches: SQL[] = [sql`${orders.number} ilike ${like}`, sql`${orders.contactName} ilike ${like}`, sql`${orders.city} ilike ${like}`];
  if (search.phoneDigits) matches.push(sql`${orders.phone} like ${`%${escapeLike(search.phoneDigits)}%`}`);
  return or(...matches);
}

/** Keyset condition for "after the cursor" in (needed_by asc nulls last, created_at, id) order. */
function afterCursor(cursor: OrderListFilter["cursor"]): SQL | undefined {
  if (!cursor) return undefined;
  const sameDayAfter = sql`(${orders.createdAt}, ${orders.id}) > (${cursor.createdAt.toISOString()}::timestamptz, ${cursor.id}::uuid)`;
  if (cursor.neededBy === null) return sql`${orders.neededBy} is null and ${sameDayAfter}`;
  const day = sql`${cursor.neededBy}::date`;
  return sql`(${orders.neededBy} > ${day} or (${orders.neededBy} = ${day} and ${sameDayAfter}) or ${orders.neededBy} is null)`;
}

function filterWhere(filter: Pick<OrderListFilter, "search" | "neededBefore">): SQL[] {
  const where: SQL[] = [];
  const search = searchWhere(filter.search);
  if (search) where.push(search);
  if (filter.neededBefore) where.push(lte(orders.neededBy, filter.neededBefore));
  return where;
}

/** Board, order view, overview and export reads (the `StaffOrderReader` port). */
export class DrizzleStaffOrderReader implements StaffOrderReader {
  async list(db: DbOrTx, filter: OrderListFilter): Promise<StaffOrderRecord[]> {
    const where = [eq(orders.stage, filter.stage), ...filterWhere(filter)];
    const after = afterCursor(filter.cursor);
    if (after) where.push(after);
    return this.select(db).where(and(...where)).orderBy(...ORDER_BY).limit(filter.limit + 1);
  }

  async countByStage(db: DbOrTx, filter: Pick<OrderListFilter, "search" | "neededBefore">): Promise<Map<OrderStage, number>> {
    const rows = await db.select({ stage: orders.stage, n: count() }).from(orders).where(and(...filterWhere(filter))).groupBy(orders.stage);
    return new Map(rows.map((row) => [row.stage, row.n]));
  }

  async findById(db: DbOrTx, orderId: string): Promise<StaffOrderRecord | null> {
    const [row] = await this.select(db).where(eq(orders.id, orderId));
    return row ?? null;
  }

  async items(db: DbOrTx, orderId: string): Promise<StaffOrderItemRecord[]> {
    const items = await db
      .select({
        id: orderItems.id, productName: orderItems.productName, kind: orderItems.kind, sizeLabel: orderItems.sizeLabel,
        sizeDims: orderItems.sizeDims, colourName: orderItems.colourName, frameTypeName: orderItems.frameTypeName, qty: orderItems.qty, unitPriceCents: orderItems.unitPriceCents,
        personalisation: orderItems.personalisation, instructions: orderItems.instructions,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.createdAt), asc(orderItems.id));
    if (items.length === 0) return [];
    const photos = await db
      .select({ itemId: orderItemPhotos.orderItemId, uploadId: orderItemPhotos.uploadId, slot: orderItemPhotos.slot })
      .from(orderItemPhotos)
      .where(inArray(orderItemPhotos.orderItemId, items.map((item) => item.id)))
      .orderBy(asc(orderItemPhotos.slot));
    return items.map((item) => ({ ...item, photos: photos.filter((p) => p.itemId === item.id).map(({ uploadId, slot }) => ({ uploadId, slot })) }));
  }

  async addOns(db: DbOrTx, orderId: string): Promise<{ readonly name: string; readonly priceCents: number }[]> {
    return db.select({ name: orderAddOns.nameSnapshot, priceCents: orderAddOns.priceCents }).from(orderAddOns).where(eq(orderAddOns.orderId, orderId)).orderBy(asc(orderAddOns.nameSnapshot));
  }

  async productionChecks(db: DbOrTx, orderId: string): Promise<{ readonly step: ProductionStep; readonly doneAt: Date }[]> {
    return db.select({ step: productionChecks.step, doneAt: productionChecks.doneAt }).from(productionChecks).where(eq(productionChecks.orderId, orderId));
  }

  async shipment(db: DbOrTx, orderId: string): Promise<{ readonly courier: string; readonly tracking: string; readonly shippedAt: Date } | null> {
    const [row] = await db.select({ courier: shipments.courier, tracking: shipments.tracking, shippedAt: shipments.shippedAt }).from(shipments).where(eq(shipments.orderId, orderId));
    return row ?? null;
  }

  async events(db: DbOrTx, orderId: string): Promise<OrderEventRecord[]> {
    return db
      .select({ id: orderEvents.id, type: orderEvents.type, actorType: orderEvents.actorType, data: orderEvents.data, createdAt: orderEvents.createdAt })
      .from(orderEvents)
      .where(eq(orderEvents.orderId, orderId))
      .orderBy(asc(orderEvents.createdAt), asc(orderEvents.id));
  }

  async deadlines(db: DbOrTx, stages: readonly OrderStage[], limit: number): Promise<StaffOrderRecord[]> {
    return this.select(db).where(and(inArray(orders.stage, [...stages]), isNotNull(orders.neededBy))).orderBy(...ORDER_BY).limit(limit);
  }

  async createdBetween(db: DbOrTx, from: Date, to: Date): Promise<StaffOrderRecord[]> {
    return this.select(db).where(and(gte(orders.createdAt, from), lt(orders.createdAt, to))).orderBy(asc(orders.createdAt), asc(orders.id));
  }

  private select(db: DbOrTx) {
    return db.select(columns).from(orders).leftJoin(shipments, eq(shipments.orderId, orders.id)).$dynamic();
  }
}
