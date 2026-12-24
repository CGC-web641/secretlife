import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import type { District } from "@/shared/districts";
import type { BankDetailsDto, CheckoutNext, PaymentMethod } from "@/shared/schemas/checkout";
import type { QuoteDto, QuoteInput } from "@/shared/schemas/pricing";

// Ports the checkout module needs. Each is implemented by the module that owns the data and
// handed in by the composition root, so checkout never touches another module's tables.

export type ProofChannel = "whatsapp" | "email";

/** What checkout needs to know about a product to check a cart line and snapshot it. */
export interface CheckoutProductRecord {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly kind: "personalised" | "wall_art";
  readonly photoSlots: number;
  readonly textFields: readonly string[];
  /** The owner's label, or no pieces left. The product can wait in a cart but can't be ordered. */
  readonly soldOut: boolean;
  /** Pieces left; null = not counted. */
  readonly stockQuantity: number | null;
}

export interface CheckoutSizeRecord {
  readonly id: string;
  readonly label: string;
  readonly widthIn: string;
  readonly heightIn: string;
}

export interface CheckoutColourRecord {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
}

export interface CheckoutFrameTypeRecord {
  readonly id: string;
  readonly name: string;
}

/** Catalogue snapshots. Implemented by the catalog module. Reads through the caller's transaction. */
export interface CheckoutCatalog {
  snapshot(
    db: DbOrTx,
    ids: { readonly productIds: readonly string[]; readonly sizeIds: readonly string[]; readonly colourIds: readonly string[]; readonly frameTypeIds: readonly string[] },
  ): Promise<{
    readonly products: readonly CheckoutProductRecord[];
    readonly sizes: readonly CheckoutSizeRecord[];
    readonly colours: readonly CheckoutColourRecord[];
    readonly frameTypes: readonly CheckoutFrameTypeRecord[];
  }>;
}

/** Takes wall art off the shelf for a new order (ADR 0033). Implemented by the catalog module. */
export interface CheckoutStock {
  /** Takes the pieces, or as many as are left; products that aren't counted are missing from the answer. */
  takeUpTo(tx: Tx, wanted: readonly { readonly productId: string; readonly qty: number }[]): Promise<ReadonlyMap<string, number>>;
}

export interface CheckoutSettings {
  readonly bankTransferEnabled: boolean;
  readonly bankDetails: Omit<BankDetailsDto, "reference">;
  /** Hours before an unpaid order lapses, per method (owner setting). */
  readonly unpaidExpiryHours: { readonly card: number; readonly bank: number };
}

/** Payment feature flags and bank details. Implemented by the settings module. */
export interface CheckoutSettingsSource {
  checkoutSettings(db: DbOrTx): Promise<CheckoutSettings>;
}

/** Server-side prices. The pricing module's `PricingService` satisfies it. */
export interface CheckoutQuotes {
  quote(input: QuoteInput, tx?: Tx): Promise<QuoteDto>;
}

/** Moves the cart's verified photos to the order. The uploads module's lifecycle service satisfies it. */
export interface CheckoutPhotos {
  attachToOrder(tx: Tx, rc: RequestContext, input: { readonly uploadIds: readonly string[]; readonly orderId: string; readonly cartId: string }): Promise<void>;
}

/** The signed-in customer's contact details. The customers module's account service satisfies it. */
export interface CheckoutCustomers {
  getProfile(rc: RequestContext): Promise<{ readonly fullName: string; readonly email: string }>;
}

/** Saves the delivery address to the account. The customers module's address service satisfies it. */
export interface CheckoutAddressBook {
  addAddress(
    rc: RequestContext,
    input: {
      readonly label: string;
      readonly recipientName: string;
      readonly line1: string;
      readonly line2: string | null;
      readonly city: string;
      readonly district: string;
      readonly postalCode: string | null;
      readonly makeDefault: boolean;
    },
  ): Promise<{ readonly id: string }>;
}

/** The new order as payment methods see it. */
export interface PlacedOrder {
  readonly id: string;
  readonly number: string;
  readonly customerId: string;
  readonly totalCents: number;
  readonly contactName: string;
  readonly contactEmail: string;
  readonly phone: string;
  readonly address: string;
  readonly city: string;
  /** A short description for the payment page, e.g. "Classic Photo Frame × 2". */
  readonly itemsSummary: string;
}

/**
 * Starts a card payment inside the order's transaction (the payments module, prompt 08), and can
 * rebuild the same answer later without side effects (an idempotent replay of `createOrder`).
 */
export interface CardPaymentStarter {
  startCardPayment(tx: Tx, rc: RequestContext, order: PlacedOrder): Promise<CheckoutNext>;
  resumeCardPayment(db: DbOrTx, order: PlacedOrder): Promise<CheckoutNext>;
}

export interface NewOrderRecord {
  readonly id: string;
  readonly customerId: string;
  readonly idempotencyKey: string;
  readonly paymentMethod: PaymentMethod;
  readonly subtotalCents: number;
  readonly addonsCents: number;
  readonly shippingCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly contactName: string;
  readonly contactEmail: string;
  readonly phone: string;
  readonly address: string;
  readonly apartment: string | null;
  readonly city: string;
  readonly district: District;
  readonly postalCode: string | null;
  readonly occasion: string | null;
  readonly neededBy: string | null;
  readonly giftMessage: string | null;
  readonly proofChannel: ProofChannel;
  readonly termsVersion: string;
  readonly termsText: string;
  readonly expiresAt: Date | null;
  readonly now: Date;
}

export interface NewOrderItemRecord {
  readonly id: string;
  readonly productId: string;
  readonly productName: string;
  readonly productSlug: string;
  readonly kind: "personalised" | "wall_art";
  readonly sizeLabel: string;
  readonly sizeDims: string;
  readonly colourName: string;
  readonly colourHex: string;
  /** Null when the product offered no frame types. */
  readonly frameTypeName: string | null;
  readonly unitPriceCents: number;
  readonly qty: number;
  /** Pieces taken from the product's stock; null when it isn't counted. */
  readonly stockTaken: number | null;
  readonly personalisation: Readonly<Record<string, string>>;
  readonly instructions: string | null;
  /** Photos in slot order (slot 1 first); `id` is the new order_item_photos row id. */
  readonly photos: readonly { readonly id: string; readonly uploadId: string }[];
}

export interface StoredOrder extends Omit<PlacedOrder, "itemsSummary"> {
  readonly paymentMethod: PaymentMethod;
  readonly paymentStatus: string;
  readonly stage: string;
  readonly subtotalCents: number;
  readonly addonsCents: number;
  readonly shippingCents: number;
  readonly discountCents: number;
  readonly neededBy: string | null;
}

/** Order writes and reads for checkout. Implemented by the orders module (it owns the tables). */
export interface CheckoutOrderStore {
  findByIdempotencyKey(db: DbOrTx, key: string): Promise<StoredOrder | null>;
  findByNumberForCustomer(db: DbOrTx, customerId: string, number: string): Promise<StoredOrder | null>;
  /** The phone on the customer's most recent order, for pre-filling checkout. */
  lastPhoneForCustomer(db: DbOrTx, customerId: string): Promise<string | null>;
  /** Inserts the order and returns its number (from the sequence). */
  insertOrder(tx: Tx, order: NewOrderRecord): Promise<{ readonly number: string }>;
  insertItems(tx: Tx, orderId: string, items: readonly NewOrderItemRecord[], now: Date): Promise<void>;
  insertAddOns(tx: Tx, orderId: string, addOns: readonly { readonly id: string; readonly addOnId: string; readonly name: string; readonly priceCents: number }[]): Promise<void>;
  addEvent(tx: Tx, event: { readonly id: string; readonly orderId: string; readonly type: string; readonly rc: RequestContext; readonly data: Readonly<Record<string, unknown>>; readonly now: Date }): Promise<void>;
  itemsFor(db: DbOrTx, orderId: string): Promise<readonly { readonly productName: string; readonly sizeLabel: string; readonly colourName: string | null; readonly frameTypeName: string | null; readonly qty: number }[]>;
}
