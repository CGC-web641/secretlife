import { z } from "zod";
import { addDays, colomboDate, isIsoDate } from "@/shared/colombo-date";
import { SRI_LANKA_DISTRICTS } from "@/shared/districts";
import { normaliseLkMobile } from "@/shared/phone";
import { QUOTE_LIMITS, QuoteItemInput } from "./pricing";

// Checkout (prompt 07 with the customer-accounts amendment). One schema for the checkout form and
// the `createOrder` action. Strict everywhere: a price or total sent by the browser is an error.
// Parsing is idempotent (optional text accepts null), because the action and the service both parse.

export const PAYMENT_METHODS = ["card", "bank"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PROOF_CHANNELS = ["whatsapp", "email"] as const;
/** The furthest ahead a needed-by date may be. */
export const NEEDED_BY_MAX_DAYS = 365;
/** Photos per frame: the database allows slots 1–12. */
export const MAX_PHOTO_SLOTS = 12;

const optionalText = (max: number, message: string) =>
  z.string().trim().max(max, message).nullish().transform((value) => (value ? value : null));

export const PhoneInput = z
  .string()
  .max(32, "Enter a Sri Lankan mobile number, e.g. 077 123 4567.")
  .transform((value, ctx) => {
    const phone = normaliseLkMobile(value);
    if (phone === null) ctx.addIssue({ code: "custom", message: "Enter a Sri Lankan mobile number, e.g. 077 123 4567." });
    return phone ?? "";
  });

export const CheckoutItemInput = QuoteItemInput.extend({
  /** Upload ids in slot order. The service checks the count against the product's photo slots. */
  photoUploadIds: z.array(z.uuid("Upload your photo again.")).max(MAX_PHOTO_SLOTS).default([]),
  /** Keys must be the product's text fields (checked by the service). */
  personalisation: z
    .record(z.string().regex(/^[a-z_]{1,20}$/), z.string().trim().max(120, "Use at most 120 characters."))
    .default({}),
  instructions: optionalText(500, "Use at most 500 characters."),
}).strict();

/** Fields that don't depend on today's date (the shape the browser builds). */
const CreateOrderShape = z.strictObject({
  /** Made once when the checkout page loads; a retry with the same key returns the same order. */
  idempotencyKey: z.uuid(),
  items: z.array(CheckoutItemInput).min(1, "Your cart is empty.").max(QUOTE_LIMITS.items, "Your cart has too many items."),
  addOnCodes: z
    .array(z.string().regex(/^[a-z0-9_]{1,40}$/, "Choose a valid extra."))
    .max(QUOTE_LIMITS.addOns)
    .refine((codes) => new Set(codes).size === codes.length, "Each extra can be chosen once.")
    .default([]),
  contactName: z.string().trim().min(2, "Enter the recipient's name.").max(80, "Use at most 80 characters."),
  phone: PhoneInput,
  address: z.string().trim().min(3, "Enter the street address.").max(120, "Use at most 120 characters."),
  apartment: optionalText(120, "Use at most 120 characters."),
  city: z.string().trim().min(2, "Enter the city or town.").max(60, "Use at most 60 characters."),
  district: z.enum(SRI_LANKA_DISTRICTS, "Choose a district."),
  postalCode: z
    .string()
    .trim()
    .nullish()
    .transform((value) => (value ? value : null))
    .pipe(z.string().regex(/^[0-9]{5}$/, "Postal codes have 5 digits.").nullable()),
  /** Also save this address to the account (best effort, after the order is placed). */
  saveAddress: z.boolean().default(false),
  occasion: optionalText(40, "Use at most 40 characters."),
  neededBy: z
    .string()
    .nullish()
    .transform((value) => (value ? value : null))
    .refine((value) => value === null || isIsoDate(value), "Choose a valid date."),
  giftMessage: optionalText(300, "Use at most 300 characters."),
  proofChannel: z.enum(PROOF_CHANNELS, "Choose how we send your proof."),
  paymentMethod: z.enum(PAYMENT_METHODS, "Choose a payment method."),
  /** The terms version shown next to the checkbox; must be the current one. */
  termsVersion: z.string().min(1).max(20),
  acceptTerms: z.literal(true, "Please accept the terms to place your order."),
});

/**
 * The `createOrder` input, with the needed-by window measured from `today` (YYYY-MM-DD in Colombo):
 * from today up to 365 days ahead. The server passes its clock's date; the form passes the
 * shopper's, and the server checks again.
 */
export function createOrderSchema(today: string): typeof CreateOrderShape {
  const latest = addDays(today, NEEDED_BY_MAX_DAYS);
  return CreateOrderShape.superRefine((input, ctx) => {
    if (input.neededBy === null || !isIsoDate(input.neededBy)) return;
    if (input.neededBy < today) ctx.addIssue({ code: "custom", path: ["neededBy"], message: "Choose today or a later date." });
    else if (input.neededBy > latest) ctx.addIssue({ code: "custom", path: ["neededBy"], message: "Choose a date within the next year." });
  });
}

/** Same as `createOrderSchema` with today's date in Colombo at `now`. */
export const createOrderSchemaAt = (now: Date): typeof CreateOrderShape => createOrderSchema(colomboDate(now));

/** Shape-only schema (no date window), for the action's first parse and for types. */
export const CreateOrderInput = CreateOrderShape;
export type CreateOrderInput = z.input<typeof CreateOrderShape>;
export type CreateOrderData = z.output<typeof CreateOrderShape>;
export type CheckoutItemData = z.output<typeof CheckoutItemInput>;

/** What the browser does after `createOrder`: post the PayHere form, or go to a page. */
export type CheckoutNext =
  | { readonly type: "payhere"; readonly url: string; readonly fields: Readonly<Record<string, string>> }
  | { readonly type: "redirect"; readonly url: string };

export interface CreateOrderResultDto {
  readonly orderNumber: string;
  readonly method: PaymentMethod;
  readonly next: CheckoutNext;
}

// validateCart (step 1 "Continue"): the browser sends what it showed, so the server can warn
// about price changes. Nothing here is charged.

export const ValidateCartLineInput = QuoteItemInput.extend({
  photoUploadIds: z.array(z.uuid().nullable()).max(MAX_PHOTO_SLOTS).default([]),
  /** The unit price the shopper saw when adding the item (display only, never charged). */
  shownUnitCents: z.number().int().min(0).max(100_000_000),
}).strict();

export const ValidateCartInput = z.strictObject({
  items: z.array(ValidateCartLineInput).min(1, "Your cart is empty.").max(QUOTE_LIMITS.items),
});
export type ValidateCartInput = z.input<typeof ValidateCartInput>;

export type CartProblem =
  | { readonly type: "unavailable"; readonly field: "productId" | "sizeId" | "colourId" | "frameTypeId"; readonly message: string }
  | { readonly type: "sold_out" }
  /** `available`: the most this line can have (lines of the same product share its stock). */
  | { readonly type: "not_enough_stock"; readonly available: number }
  | { readonly type: "missing_photos"; readonly missing: number }
  | { readonly type: "price_changed"; readonly oldUnit: number; readonly newUnit: number };

export interface CartValidationDto {
  readonly ok: boolean;
  /** One entry per input line, in order; `problems` is empty for a good line. */
  readonly lines: readonly { readonly index: number; readonly problems: readonly CartProblem[] }[];
}

/** Bank details shown for bank-transfer orders (from settings). */
export interface BankDetailsDto {
  readonly bank: string;
  readonly branch: string;
  readonly accountName: string;
  readonly accountNumber: string;
  readonly reference: string;
}

/** The customer's view of one order after checkout. No address, email or photos. */
export interface CustomerOrderStatusDto {
  readonly number: string;
  readonly paymentMethod: PaymentMethod;
  readonly paymentStatus: string;
  readonly stage: string;
  readonly items: readonly { readonly productName: string; readonly sizeLabel: string; readonly colourName: string | null; readonly frameTypeName: string | null; readonly qty: number }[];
  readonly totals: { readonly subtotalCents: number; readonly addonsCents: number; readonly shippingCents: number; readonly discountCents: number; readonly totalCents: number };
  readonly neededBy: string | null;
  /** Only for bank-transfer orders. */
  readonly bank: BankDetailsDto | null;
  /** The order id to attach a bank slip to: only for an unpaid bank-transfer order (the owner's own). */
  readonly slipOrderId: string | null;
}

export interface OrderPaymentStatusDto {
  readonly paymentStatus: string;
  readonly stage: string;
}
