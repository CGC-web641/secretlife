import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import { decodeCursor, toPage, type Page, type PageParams } from "@/server/lib/pagination";
import { CUSTOMER_EVENT_TYPES, maskAddressLine, maskPhone } from "./domain/personal-data";
import type { CustomerOrderRepository, CustomerOrderRow, OrderItemRow } from "./ports";
import type { CustomerOrderDetailDto, CustomerOrderItemDto, CustomerOrderSummaryDto, OrderItemDto } from "./schemas";
import type { CustomerOrderFiles, OrderSettingsSource, StaffOrderReader } from "./staff-ports";

export interface CustomerOrderQueryDeps {
  readonly db: DbOrTx;
  readonly orders: CustomerOrderRepository;
  /** Photo placement and the shipment (shared with the staff view). */
  readonly staffOrders: Pick<StaffOrderReader, "items" | "shipment">;
  /** From the uploads module: signed links to the order's own files. */
  readonly files: CustomerOrderFiles;
  readonly settings: Pick<OrderSettingsSource, "trackingUrl">;
}

function requireCustomerId(rc: RequestContext): RequestContext["actor"] & { type: "customer" } {
  if (rc.actor.type !== "customer") throw new UnauthorizedError("Please log in to continue.");
  return rc.actor;
}

/**
 * "My orders" for the signed-in customer. Every lookup is scoped to the customer id from the
 * session: someone else's order number is a 404, exactly like a number that doesn't exist.
 */
export class CustomerOrderQueryService {
  constructor(private readonly d: CustomerOrderQueryDeps) {}

  /** The customer's orders, newest first, cursor-paginated. Customers only. */
  async listMyOrders(rc: RequestContext, params: PageParams): Promise<Page<CustomerOrderSummaryDto>> {
    const actor = requireCustomerId(rc);
    const cursor = params.cursor ? decodeCursor(params.cursor) : null;
    const rows = await this.d.orders.listForCustomer(this.d.db, actor.id, cursor, params.limit);
    const page = toPage(rows, params.limit);
    const items = await this.d.orders.itemsFor(this.d.db, page.items.map((row) => row.id));
    return { items: page.items.map((row) => toSummary(row, items.get(row.id) ?? [])), nextCursor: page.nextCursor };
  }

  /** The latest order for the account overview card, or null. Customers only. */
  async latestOrder(rc: RequestContext): Promise<CustomerOrderSummaryDto | null> {
    const page = await this.listMyOrders(rc, { limit: 1 });
    return page.items[0] ?? null;
  }

  /**
   * One order with its items and photo thumbnails, a customer-safe timeline (no internal notes or
   * checks), the payment breakdown, the shipment and a masked delivery address.
   * @throws NotFoundError when the number isn't one of this customer's orders.
   */
  async getMyOrder(rc: RequestContext, number: string): Promise<CustomerOrderDetailDto> {
    const actor = requireCustomerId(rc);
    const row = await this.d.orders.findByNumberForCustomer(this.d.db, actor.id, number);
    if (!row) throw new NotFoundError("We couldn't find that order.");
    const [items, events, shipment] = await Promise.all([this.d.staffOrders.items(this.d.db, row.id), this.d.orders.eventsFor(this.d.db, row.id), this.d.staffOrders.shipment(this.d.db, row.id)]);
    const withPhotos = await Promise.all(items.map(async (item): Promise<CustomerOrderItemDto> => ({
      ...toItem(item),
      photos: await Promise.all(item.photos.map(async (photo) => ({ slot: photo.slot, thumbUrl: await this.d.files.signOrderFile({ uploadId: photo.uploadId, orderId: row.id, variant: "thumb" }) }))),
    })));
    return {
      ...toSummary(row, items),
      items: withPhotos,
      timeline: events.filter((event) => CUSTOMER_EVENT_TYPES.has(event.type)).map((event) => ({ type: event.type, at: event.createdAt.toISOString() })),
      shipment: shipment ? { ...shipment, shippedAt: shipment.shippedAt.toISOString(), trackingUrl: await this.d.settings.trackingUrl(this.d.db, shipment.courier, shipment.tracking) } : null,
      payment: {
        subtotalCents: row.subtotalCents, addonsCents: row.addonsCents, shippingCents: row.shippingCents,
        discountCents: row.discountCents, totalCents: row.totalCents,
      },
      delivery: {
        name: row.contactName, phone: maskPhone(row.phone), address: maskAddressLine(row.address), apartment: row.apartment ? maskAddressLine(row.apartment) : null,
        city: row.city, district: row.district, postalCode: row.postalCode,
      },
    };
  }
}

function toItem(item: OrderItemRow): OrderItemDto {
  return {
    productName: item.productName, sizeLabel: item.sizeLabel, colourName: item.colourName, frameTypeName: item.frameTypeName, qty: item.qty,
    unitPriceCents: item.unitPriceCents, personalisation: item.personalisation,
  };
}

function toSummary(row: CustomerOrderRow, items: readonly OrderItemRow[]): CustomerOrderSummaryDto {
  return {
    number: row.number, placedAt: row.createdAt.toISOString(), stage: row.stage, paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus, totalCents: row.totalCents, itemCount: items.reduce((sum, item) => sum + item.qty, 0),
  };
}
