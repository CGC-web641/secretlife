import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { OrderSettingsSource, StaffOrderReader } from "./staff-ports";

/** What a customer email may say about an order: no address, phone, photos or personalisation. */
export interface NotificationOrderRecord {
  readonly id: string;
  readonly number: string;
  readonly contactName: string;
  readonly contactEmail: string;
  readonly paymentMethod: "card" | "bank";
  readonly totalCents: number;
  readonly items: readonly { readonly productName: string; readonly qty: number }[];
  readonly shipment: { readonly courier: string; readonly tracking: string; readonly trackingUrl: string | null } | null;
}

/** The notifications module's `NotificationOrders` port (prompt 11). */
export class NotificationOrderAccess {
  constructor(private readonly d: { readonly orders: StaffOrderReader; readonly settings: OrderSettingsSource }) {}

  async notice(db: DbOrTx, orderId: string): Promise<NotificationOrderRecord | null> {
    const order = await this.d.orders.findById(db, orderId);
    if (!order) return null;
    const [items, shipment] = await Promise.all([this.d.orders.items(db, orderId), this.d.orders.shipment(db, orderId)]);
    return {
      id: order.id, number: order.number, contactName: order.contactName, contactEmail: order.contactEmail,
      paymentMethod: order.paymentMethod, totalCents: order.totalCents,
      items: items.map((item) => ({ productName: item.productName, qty: item.qty })),
      shipment: shipment && { courier: shipment.courier, tracking: shipment.tracking, trackingUrl: await this.d.settings.trackingUrl(db, shipment.courier, shipment.tracking) },
    };
  }
}
