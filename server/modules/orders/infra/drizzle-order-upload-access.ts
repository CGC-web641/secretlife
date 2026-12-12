import "server-only";
import { asc, eq } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { orderItemPhotos, orderItems, orders } from "@/server/db/schema";
import type { OrderAccess } from "@/server/modules/uploads";

/** Orders as the uploads module needs them: who owns an order, and where a photo sits in it. */
export class DrizzleOrderUploadAccess implements OrderAccess {
  async orderOwner(db: DbOrTx, orderId: string): Promise<{ readonly customerId: string; readonly number: string } | null> {
    const [row] = await db.select({ customerId: orders.customerId, number: orders.number }).from(orders).where(eq(orders.id, orderId));
    return row ?? null;
  }

  async photoPlacement(db: DbOrTx, uploadId: string): Promise<{ readonly orderNumber: string; readonly item: number; readonly slot: number } | null> {
    const [photo] = await db.select({ orderId: orderItems.orderId, itemId: orderItems.id, slot: orderItemPhotos.slot, orderNumber: orders.number })
      .from(orderItemPhotos)
      .innerJoin(orderItems, eq(orderItems.id, orderItemPhotos.orderItemId))
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(eq(orderItemPhotos.uploadId, uploadId))
      .limit(1);
    if (!photo) return null;
    // Items are numbered in the order they were added to the order.
    const items = await db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.orderId, photo.orderId)).orderBy(asc(orderItems.createdAt), asc(orderItems.id));
    return { orderNumber: photo.orderNumber, item: items.findIndex((i) => i.id === photo.itemId) + 1, slot: photo.slot };
  }
}
