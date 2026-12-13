import "server-only";
import { enforceRateLimit, type RateLimiter } from "@/server/adapters/rate-limit/types";
import type { DbOrTx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { NotFoundError } from "@/server/lib/errors";
import type { CustomerOrderStatusDto, OrderPaymentStatusDto } from "@/shared/schemas/checkout";
import type { CheckoutOrderStore, CheckoutSettingsSource, StoredOrder } from "./ports";

/** The return page polls every few seconds: 60 a minute per IP. */
export const ORDER_STATUS_RATE_LIMIT = { limit: 60, windowSeconds: 60 } as const;
const ORDER_NUMBER = /^SL[0-9]{1,10}$/;
/** Payment states in which a bank-transfer customer can still send a slip. */
const SLIP_OPEN: readonly string[] = ["pending", "expired"];

export interface OrderStatusDeps {
  readonly db: DbOrTx;
  readonly rateLimiter: RateLimiter;
  readonly guard: { requireCustomer(rc: RequestContext): { readonly id: string } };
  readonly orders: CheckoutOrderStore;
  readonly settings: CheckoutSettingsSource;
}

/**
 * What the customer sees right after checkout (success and return pages, status polling). Scoped
 * to the session's customer: another customer's order number is a 404, like a missing one.
 */
export class OrderStatusService {
  constructor(private readonly d: OrderStatusDeps) {}

  /**
   * Status, items, totals, needed-by date and, for bank transfers, the bank details. No address,
   * email or photos. Customers only. @throws UnauthorizedError, NotFoundError.
   */
  async getOrderForCustomer(rc: RequestContext, number: string): Promise<CustomerOrderStatusDto> {
    const order = await this.load(rc, number);
    const [items, bank] = await Promise.all([
      this.d.orders.itemsFor(this.d.db, order.id),
      order.paymentMethod === "bank" ? this.d.settings.checkoutSettings(this.d.db).then((s) => ({ ...s.bankDetails, reference: order.number })) : null,
    ]);
    return {
      number: order.number, paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus, stage: order.stage, items,
      totals: { subtotalCents: order.subtotalCents, addonsCents: order.addonsCents, shippingCents: order.shippingCents, discountCents: order.discountCents, totalCents: order.totalCents },
      neededBy: order.neededBy, bank,
      slipOrderId: order.paymentMethod === "bank" && SLIP_OPEN.includes(order.paymentStatus) && order.stage !== "cancelled" ? order.id : null,
    };
  }

  /** `{ paymentStatus, stage }` for the return page's polling. 60 a minute per IP. @throws 401, 404, 429. */
  async getStatus(rc: RequestContext, number: string): Promise<OrderPaymentStatusDto> {
    await enforceRateLimit(this.d.rateLimiter, `order-status:ip:${rc.ip ?? "unknown"}`, ORDER_STATUS_RATE_LIMIT);
    const order = await this.load(rc, number);
    return { paymentStatus: order.paymentStatus, stage: order.stage };
  }

  /** The phone on the customer's last order, to pre-fill checkout. Customers only. */
  async lastPhone(rc: RequestContext): Promise<string | null> {
    const { id } = this.d.guard.requireCustomer(rc);
    return this.d.orders.lastPhoneForCustomer(this.d.db, id);
  }

  private async load(rc: RequestContext, number: string): Promise<StoredOrder> {
    const { id } = this.d.guard.requireCustomer(rc);
    const order = ORDER_NUMBER.test(number) ? await this.d.orders.findByNumberForCustomer(this.d.db, id, number) : null;
    if (!order) throw new NotFoundError("We couldn't find that order.");
    return order;
  }
}
