import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { auditLog, orderEvents, orderItemPhotos, orderItems, orders, outbox, productionChecks, shipments, uploads } from "@/server/db/schema";
import type { AdminUserId, CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { PRODUCTION_STEPS } from "@/shared/schemas/orders";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

type OrderRow = typeof orders.$inferSelect;

export interface OrdersHarness {
  readonly c: TestContainer;
  readonly f: Factories;
  readonly db: Db;
  readonly owner: RequestContext;
  readonly designer: RequestContext;
  readonly customer: RequestContext;
  readonly anonymous: RequestContext;
  readonly ownerId: string;
  /** A paid card order in `new` by default. */
  order(overrides?: Parameters<Factories["makeOrder"]>[0]): Promise<OrderRow>;
  /** Adds `count` verified photos (with thumbnails) to the order's first item; returns their upload ids in slot order. */
  photos(order: OrderRow, count: number, itemIndex?: number): Promise<string[]>;
  /** Ticks production steps directly in the database. */
  tick(orderId: string, steps?: readonly string[]): Promise<void>;
  orderRow(id: string): Promise<OrderRow>;
  events(orderId: string): Promise<(typeof orderEvents.$inferSelect)[]>;
  audit(action: string): Promise<(typeof auditLog.$inferSelect)[]>;
  outbox(type: string): Promise<(typeof outbox.$inferSelect)[]>;
  shipments(orderId: string): Promise<(typeof shipments.$inferSelect)[]>;
  upload(id: string): Promise<typeof uploads.$inferSelect>;
}

export async function createOrdersHarness(db: Db): Promise<OrdersHarness> {
  const c = createTestContainer(db, { now: "2026-12-10T04:30:00.000Z" });
  const f = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const customerRow = await f.makeCustomer({ fullName: "Nethmi Perera" });
  const ownerRow = await f.makeAdmin({ role: "owner" });
  const designerRow = await f.makeAdmin({ role: "designer" });
  const now = () => c.ports.clock.now();

  const photos: OrdersHarness["photos"] = async (order, count, itemIndex = 0) => {
    const items = await db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(asc(orderItems.createdAt), asc(orderItems.id));
    const item = items[itemIndex];
    if (!item) throw new Error("order has no such item");
    const ids: string[] = [];
    for (let slot = 1; slot <= count; slot++) {
      const upload = await f.makeUpload({ ownerType: "order", ownerRef: order.id, thumbKey: `test/thumb-${order.number.toLowerCase()}-${itemIndex}-${slot}.webp` });
      await db.insert(orderItemPhotos).values({ id: c.ports.random.uuid(), orderItemId: item.id, slot, uploadId: upload.id });
      ids.push(upload.id);
    }
    return ids;
  };

  return {
    c, f, db, photos,
    owner: testRequestContext({ type: "admin", id: ownerRow.id as AdminUserId, role: "owner" }),
    designer: testRequestContext({ type: "admin", id: designerRow.id as AdminUserId, role: "designer" }),
    customer: testRequestContext({ type: "customer", id: customerRow.id as CustomerId, verified: true }),
    anonymous: testRequestContext(),
    ownerId: ownerRow.id,
    order: (overrides = {}) => f.makeOrder({ customer: customerRow, stage: "new", paymentStatus: "paid", ...overrides }),
    async tick(orderId, steps = PRODUCTION_STEPS) {
      for (const step of steps) {
        await db.insert(productionChecks).values({ id: c.ports.random.uuid(), orderId, step: step as (typeof PRODUCTION_STEPS)[number], doneBy: ownerRow.id, doneAt: now() });
      }
    },
    async orderRow(id) {
      const [row] = await db.select().from(orders).where(eq(orders.id, id));
      if (!row) throw new Error(`no order ${id}`);
      return row;
    },
    events: (orderId) => db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.createdAt), asc(orderEvents.id)),
    audit: (action) => db.select().from(auditLog).where(eq(auditLog.action, action)),
    outbox: (type) => db.select().from(outbox).where(eq(outbox.type, type)),
    shipments: (orderId) => db.select().from(shipments).where(and(eq(shipments.orderId, orderId))),
    async upload(id) {
      const [row] = await db.select().from(uploads).where(eq(uploads.id, id));
      if (!row) throw new Error(`no upload ${id}`);
      return row;
    },
  };
}
