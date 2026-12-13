import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { HumanVerifier } from "@/server/adapters/human-check/types";
import type { Random } from "@/server/adapters/random";
import { enforceRateLimit, type RateLimiter } from "@/server/adapters/rate-limit/types";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { CartSession } from "@/server/domain/cart-session";
import { PhoneNumber } from "@/server/domain/phone-number";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError, ValidationError } from "@/server/lib/errors";
import type { Logger } from "@/server/lib/logger";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { isUniqueViolation } from "@/server/lib/pg-errors";
import { parseInput } from "@/server/lib/validation";
import { CURRENT_TERMS } from "@/shared/legal/terms-versions";
import { createOrderSchemaAt, type CreateOrderData, type CreateOrderResultDto } from "@/shared/schemas/checkout";
import { buildOrderItems, itemsSummary, orderTotals } from "./domain/order-builder";
import type { PaymentMethodHandler, PaymentMethodRegistry } from "./domain/payment-methods";
import type {
  CheckoutAddressBook,
  CheckoutCatalog,
  CheckoutCustomers,
  CheckoutOrderStore,
  CheckoutPhotos,
  CheckoutQuotes,
  CheckoutSettings,
  CheckoutSettingsSource,
  PlacedOrder,
} from "./ports";

/** Order attempts per hour (prompt 07, plus per customer for accounts). */
export const CHECKOUT_RATE_LIMITS = {
  ip: { limit: 10, windowSeconds: 3600 },
  phone: { limit: 5, windowSeconds: 3600 },
  customer: { limit: 10, windowSeconds: 3600 },
} as const;

export interface CustomerGuardPort {
  requireVerifiedCustomer(rc: RequestContext): { readonly id: string };
}

export interface CreateOrderDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly rateLimiter: RateLimiter;
  readonly human: HumanVerifier;
  readonly guard: CustomerGuardPort;
  readonly orders: CheckoutOrderStore;
  readonly catalog: CheckoutCatalog;
  readonly settings: CheckoutSettingsSource;
  readonly quotes: CheckoutQuotes;
  readonly photos: CheckoutPhotos;
  readonly customers: CheckoutCustomers;
  readonly addressBook: CheckoutAddressBook;
  readonly methods: PaymentMethodRegistry;
}

interface Placement {
  readonly rc: RequestContext;
  readonly customerId: string;
  readonly input: CreateOrderData;
  readonly handler: PaymentMethodHandler;
  readonly email: string;
  readonly cart: CartSession;
  readonly now: Date;
}

const toResult = (order: { readonly number: string; readonly paymentMethod: CreateOrderData["paymentMethod"] }, next: CreateOrderResultDto["next"]): CreateOrderResultDto =>
  ({ orderNumber: order.number, method: order.paymentMethod, next });

/** Checkout (prompt 07): turns the customer's cart into an order in one transaction. */
export class CreateOrderService {
  constructor(private readonly d: CreateOrderDeps) {}

  /**
   * Places an order for the signed-in, verified customer. Prices come from the pricing module
   * inside the transaction; photos move from the cart to the order; the payment method decides
   * what happens next. The same idempotency key returns the same order without repeating anything.
   * @throws UnauthorizedError / ForbiddenError (not signed in / email not verified),
   *   ValidationError (input, cart, photos, method, terms), RateLimitedError, ConflictError
   *   (the key belongs to someone else's order).
   */
  async createOrder(rc: RequestContext, raw: unknown, cart: CartSession): Promise<CreateOrderResultDto> {
    const { id: customerId } = this.d.guard.requireVerifiedCustomer(rc);
    const now = this.d.clock.now();
    const input = parseInput(createOrderSchemaAt(now), raw);
    const replayed = await this.replay(customerId, input.idempotencyKey);
    if (replayed) return replayed;
    const phone = PhoneNumber.parse(input.phone);
    await this.limit(rc, customerId, phone);
    if (input.termsVersion !== CURRENT_TERMS.version) {
      throw new ValidationError(undefined, { acceptTerms: ["Our terms have changed. Please read and accept them again."] });
    }
    const settings = await this.d.settings.checkoutSettings(this.d.db);
    const handler = this.d.methods.enabled(input.paymentMethod, settings);
    await this.checkHuman(settings, input, rc);
    await this.checkCodLimit(settings, input, phone);
    const { email } = await this.d.customers.getProfile(rc);
    const placement: Placement = { rc, customerId, input: { ...input, phone: phone.e164 }, handler, email, cart, now };
    let result: CreateOrderResultDto;
    try {
      result = await this.d.tx.run((tx) => this.place(tx, placement));
    } catch (error) {
      // Two requests with the same key raced: the loser returns the winner's order.
      const winner = isUniqueViolation(error) ? await this.replay(customerId, input.idempotencyKey) : null;
      if (winner) return winner;
      throw error;
    }
    if (input.saveAddress) await this.saveAddress(rc, placement.input);
    return result;
  }

  private async replay(customerId: string, key: string): Promise<CreateOrderResultDto | null> {
    const existing = await this.d.orders.findByIdempotencyKey(this.d.db, key);
    if (!existing) return null;
    if (existing.customerId !== customerId) throw new ConflictError("This checkout was already used. Refresh the page and try again.");
    const placed: PlacedOrder = { ...existing, itemsSummary: itemsSummary(await this.d.orders.itemsFor(this.d.db, existing.id)) };
    return toResult(existing, await this.d.methods.get(existing.paymentMethod).resume(this.d.db, placed));
  }

  private async limit(rc: RequestContext, customerId: string, phone: PhoneNumber): Promise<void> {
    await enforceRateLimit(this.d.rateLimiter, `checkout:ip:${rc.ip ?? "unknown"}`, CHECKOUT_RATE_LIMITS.ip);
    await enforceRateLimit(this.d.rateLimiter, `checkout:customer:${customerId}`, CHECKOUT_RATE_LIMITS.customer);
    await enforceRateLimit(this.d.rateLimiter, `checkout:phone:${phone.e164}`, CHECKOUT_RATE_LIMITS.phone);
  }

  private async checkHuman(settings: CheckoutSettings, input: CreateOrderData, rc: RequestContext): Promise<void> {
    if (!settings.turnstileEnabled) return;
    if (await this.d.human.verify(input.turnstileToken, rc.ip)) return;
    throw new ValidationError(undefined, { turnstileToken: ["Please complete the security check and try again."] });
  }

  private async checkCodLimit(settings: CheckoutSettings, input: CreateOrderData, phone: PhoneNumber): Promise<void> {
    if (input.paymentMethod !== "cod") return;
    const open = await this.d.orders.countOpenCodForPhone(this.d.db, phone.e164);
    if (open < settings.codMaxOpenPerPhone) return;
    throw new ValidationError(undefined, {
      paymentMethod: ["You already have cash on delivery orders waiting. Please pay by card or bank transfer, or contact us."],
    });
  }

  private async place(tx: Tx, p: Placement): Promise<CreateOrderResultDto> {
    const { input, now } = p;
    const quote = await this.d.quotes.quote({ items: input.items.map(({ productId, sizeId, colourId, qty }) => ({ productId, sizeId, colourId, qty })), addOnCodes: input.addOnCodes }, tx);
    const snapshot = await this.d.catalog.snapshot(tx, {
      productIds: input.items.map((i) => i.productId), sizeIds: input.items.map((i) => i.sizeId), colourIds: input.items.map((i) => i.colourId),
    });
    const items = buildOrderItems(input.items, quote, snapshot, () => this.d.random.uuid());
    const orderId = this.d.random.uuid();
    const totals = orderTotals(quote);
    const { number } = await this.d.orders.insertOrder(tx, {
      id: orderId, customerId: p.customerId, idempotencyKey: input.idempotencyKey, paymentMethod: input.paymentMethod, ...totals,
      contactName: input.contactName, contactEmail: p.email.toLowerCase(), phone: input.phone, address: input.address, apartment: input.apartment,
      city: input.city, district: input.district, postalCode: input.postalCode, occasion: input.occasion, neededBy: input.neededBy,
      giftMessage: input.giftMessage, proofChannel: input.proofChannel, termsVersion: CURRENT_TERMS.version, termsText: CURRENT_TERMS.text,
      expiresAt: p.handler.expiresAt(now), now,
    });
    await this.d.orders.insertItems(tx, orderId, items, now);
    await this.d.orders.insertAddOns(tx, orderId, quote.addOns.map((a) => ({ id: this.d.random.uuid(), addOnId: a.id, name: a.name, priceCents: a.priceCents })));
    await this.attachPhotos(tx, p, orderId, items.flatMap((item) => item.photos.map((photo) => photo.uploadId)));
    await this.record(tx, p, { orderId, number, totalCents: totals.totalCents });
    const placed: PlacedOrder = {
      id: orderId, number, customerId: p.customerId, totalCents: totals.totalCents, contactName: input.contactName, contactEmail: p.email.toLowerCase(),
      phone: input.phone, address: input.address, city: input.city, itemsSummary: itemsSummary(items),
    };
    return toResult({ number, paymentMethod: input.paymentMethod }, await p.handler.start(tx, p.rc, placed));
  }

  private async attachPhotos(tx: Tx, p: Placement, orderId: string, uploadIds: readonly string[]): Promise<void> {
    if (uploadIds.length === 0) return;
    if (p.cart.id === null) throw new ValidationError("Some photos are no longer available. Please upload them again.");
    await this.d.photos.attachToOrder(tx, p.rc, { uploadIds, orderId, cartId: p.cart.id });
  }

  private async record(tx: Tx, p: Placement, order: { readonly orderId: string; readonly number: string; readonly totalCents: number }): Promise<void> {
    const details = { number: order.number, method: p.input.paymentMethod, totalCents: order.totalCents };
    await this.d.orders.addEvent(tx, { id: this.d.random.uuid(), orderId: order.orderId, type: "order.created", rc: p.rc, data: details, now: p.now });
    await this.d.audit.record(tx, p.rc, { action: "order.created", entityType: "order", entityId: order.orderId, details });
    await this.d.outbox.enqueue(tx, {
      type: "order.received",
      payload: { orderId: order.orderId, number: order.number, method: p.input.paymentMethod },
      dedupeKey: `order.received:${order.orderId}`,
    });
  }

  /** Best effort, after the order is placed: a full address book never fails the order. */
  private async saveAddress(rc: RequestContext, input: CreateOrderData): Promise<void> {
    try {
      await this.d.addressBook.addAddress(rc, {
        label: "Delivery", recipientName: input.contactName, line1: input.address, line2: input.apartment, city: input.city,
        district: input.district, postalCode: input.postalCode, makeDefault: false,
      });
    } catch (error) {
      this.d.log.warn("checkout.address_not_saved", { requestId: rc.requestId, error });
    }
  }
}

