import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { ValidationError } from "@/server/lib/errors";
import type { CheckoutNext, PaymentMethod } from "@/shared/schemas/checkout";
import type { CardPaymentStarter, CheckoutSettings, PlacedOrder } from "../ports";

const HOUR_MS = 60 * 60_000;

/**
 * One class per payment method (open/closed): adding a method means adding a handler, not
 * editing `createOrder`. Every new order starts in `awaiting_payment` with payment `pending`.
 */
export interface PaymentMethodHandler {
  readonly method: PaymentMethod;
  /** Whether the shop currently offers this method. */
  isEnabled(settings: CheckoutSettings): boolean;
  /** When an unpaid order lapses (the owner sets the hours per method). */
  expiresAt(now: Date, settings: CheckoutSettings): Date | null;
  /** Inside the order transaction: what the browser does next. */
  start(tx: Tx, rc: RequestContext, order: PlacedOrder): Promise<CheckoutNext>;
  /** The same answer for an idempotent replay, without side effects. */
  resume(db: DbOrTx, order: PlacedOrder): Promise<CheckoutNext>;
}

const successPage = (order: PlacedOrder): CheckoutNext => ({ type: "redirect", url: `/checkout/success?order=${order.number}` });

/** Card: PayHere's hosted page (the payments module builds the form). Off when PAYHERE_MODE=disabled. */
export class CardPaymentHandler implements PaymentMethodHandler {
  readonly method = "card";
  constructor(
    private readonly payments: CardPaymentStarter,
    private readonly available: boolean,
  ) {}
  isEnabled(): boolean {
    return this.available;
  }
  expiresAt(now: Date, settings: CheckoutSettings): Date {
    return new Date(now.getTime() + settings.unpaidExpiryHours.card * HOUR_MS);
  }
  start(tx: Tx, rc: RequestContext, order: PlacedOrder): Promise<CheckoutNext> {
    return this.payments.startCardPayment(tx, rc, order);
  }
  resume(db: DbOrTx, order: PlacedOrder): Promise<CheckoutNext> {
    return this.payments.resumeCardPayment(db, order);
  }
}

/** Bank transfer: the success page shows the bank details and links to the slip upload. 72 hours to pay by default. */
export class BankTransferHandler implements PaymentMethodHandler {
  readonly method = "bank";
  isEnabled(settings: CheckoutSettings): boolean {
    return settings.bankTransferEnabled;
  }
  expiresAt(now: Date, settings: CheckoutSettings): Date {
    return new Date(now.getTime() + settings.unpaidExpiryHours.bank * HOUR_MS);
  }
  async start(_tx: Tx, _rc: RequestContext, order: PlacedOrder): Promise<CheckoutNext> {
    return successPage(order);
  }
  async resume(_db: DbOrTx, order: PlacedOrder): Promise<CheckoutNext> {
    return successPage(order);
  }
}

export class PaymentMethodRegistry {
  constructor(private readonly handlers: readonly PaymentMethodHandler[]) {}

  /** @throws ValidationError when the method is unknown or switched off in settings. */
  enabled(method: PaymentMethod, settings: CheckoutSettings): PaymentMethodHandler {
    const handler = this.get(method);
    if (!handler.isEnabled(settings)) {
      throw new ValidationError(undefined, { paymentMethod: ["This payment method isn't available right now. Please choose another."] });
    }
    return handler;
  }

  /** The methods the shop offers right now, in display order. */
  available(settings: CheckoutSettings): PaymentMethod[] {
    return this.handlers.filter((h) => h.isEnabled(settings)).map((h) => h.method);
  }

  get(method: PaymentMethod): PaymentMethodHandler {
    const handler = this.handlers.find((h) => h.method === method);
    if (!handler) throw new ValidationError(undefined, { paymentMethod: ["Choose a payment method."] });
    return handler;
  }
}

/**
 * Until the payments module exists (prompt 08), a card order goes to its order page; nothing is
 * charged and nothing marks it paid.
 */
export class PendingCardPaymentStarter implements CardPaymentStarter {
  async startCardPayment(_tx: Tx, _rc: RequestContext, order: PlacedOrder): Promise<CheckoutNext> {
    return { type: "redirect", url: `/account/orders/${order.number}` };
  }
  async resumeCardPayment(_db: DbOrTx, order: PlacedOrder): Promise<CheckoutNext> {
    return { type: "redirect", url: `/account/orders/${order.number}` };
  }
}
