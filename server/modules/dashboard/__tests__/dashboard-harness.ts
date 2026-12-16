import { eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { orderItemPhotos, orderItems, orders, refunds } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

type OrderRow = typeof orders.$inferSelect;
type ProductRow = Awaited<ReturnType<Factories["makeProduct"]>>["product"];

/** 11:30 in Colombo on Wednesday 16 December 2026. */
export const NOW = "2026-12-16T06:00:00.000Z";
/** UTC instant of a Colombo wall-clock time, e.g. `colombo("2026-12-15", "23:45")`. */
export const colombo = (date: string, time = "12:00"): Date => new Date(new Date(`${date}T${time}:00Z`).getTime() - 330 * 60_000);

export interface DashboardHarness {
  readonly c: TestContainer;
  readonly f: Factories;
  readonly owner: RequestContext;
  readonly designer: RequestContext;
  readonly anonymous: RequestContext;
  /** A paid card order (one item at Rs 5,490 + Rs 400 delivery) unless overridden. */
  order(overrides?: Parameters<Factories["makeOrder"]>[0]): Promise<OrderRow>;
  /** A succeeded (or other status) refund against the order. */
  refund(order: OrderRow, amountCents: number, status?: "requested" | "succeeded" | "failed"): Promise<void>;
  /** Adds `qty` of `product` to an order (on top of its factory item). */
  addItem(order: OrderRow, product: ProductRow, qty: number, unitPriceCents?: number): Promise<void>;
  /** Attaches a verified photo to the order's first item. */
  addPhoto(order: OrderRow, slot: number): Promise<string>;
}

export async function createDashboardHarness(db: Db): Promise<DashboardHarness> {
  const c = createTestContainer(db, { now: NOW });
  const f = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const ownerRow = await f.makeAdmin({ role: "owner" });
  const designerRow = await f.makeAdmin({ role: "designer" });
  // Signed up long before the reporting periods, so it never counts as a sign-up.
  const customer = await f.makeCustomer({ createdAt: colombo("2026-01-01") });
  let attempts = 0;
  return {
    c, f,
    owner: testRequestContext({ type: "admin", id: ownerRow.id as AdminUserId, role: "owner" }),
    designer: testRequestContext({ type: "admin", id: designerRow.id as AdminUserId, role: "designer" }),
    anonymous: testRequestContext(),
    order: (overrides = {}) => f.makeOrder({ customer, ...overrides }),
    async refund(order, amountCents, status = "succeeded") {
      const attempt = await f.makePaymentAttempt({ order, status: "success", attemptNo: ++attempts });
      await db.insert(refunds).values({
        id: c.ports.random.uuid(), orderId: order.id, attemptId: attempt.id, amountCents, reason: "Test refund", adminId: ownerRow.id, status,
        createdAt: c.ports.clock.now(), updatedAt: c.ports.clock.now(),
      });
    },
    async addItem(order, product, qty, unitPriceCents = 100_000) {
      await db.insert(orderItems).values({
        id: c.ports.random.uuid(), orderId: order.id, productId: product.id, productName: product.name, productSlug: product.slug, kind: product.kind,
        sizeLabel: "A4", sizeDims: "8 × 12 in", unitPriceCents, qty, createdAt: c.ports.clock.now(),
      });
    },
    async addPhoto(order, slot) {
      const [item] = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
      if (!item) throw new Error("order has no item");
      const upload = await f.makeUpload({ ownerRef: order.id, thumbKey: `test/thumb-${order.id}-${slot}.webp` });
      await db.insert(orderItemPhotos).values({ id: c.ports.random.uuid(), orderItemId: item.id, slot, uploadId: upload.id });
      return upload.id;
    },
  };
}
