import type { CartLine } from "@/features/cart";
import type { ActionResult } from "@/shared/action-result";
import { previewLine } from "@/shared/pricing-display";
import {
  CreateOrderInput,
  type CartProblem,
  type CartValidationDto,
  type CreateOrderInput as CreateOrderRequest,
  type CreateOrderResultDto,
  type ValidateCartInput,
} from "@/shared/schemas/checkout";
import { formatLkr } from "@/shared/format";

/** The `validateCart` and `createOrder` server actions. */
export type ValidateCart = (input: ValidateCartInput) => Promise<ActionResult<CartValidationDto>>;
export type CreateOrder = (input: CreateOrderRequest) => Promise<ActionResult<CreateOrderResultDto>>;

/** The delivery form, as typed. The server normalises and checks it again. */
export interface DeliveryForm {
  contactName: string;
  phone: string;
  address: string;
  apartment: string;
  city: string;
  district: string;
  postalCode: string;
  occasion: string;
  neededBy: string;
  giftMessage: string;
  saveAddress: boolean;
}

export type DeliveryField = Exclude<keyof DeliveryForm, "saveAddress">;
export const DELIVERY_FIELDS: readonly DeliveryField[] = ["contactName", "phone", "address", "apartment", "city", "district", "postalCode", "occasion", "neededBy", "giftMessage"];

const DeliverySchema = CreateOrderInput.pick({
  contactName: true, phone: true, address: true, apartment: true, city: true, district: true, postalCode: true, occasion: true, neededBy: true, giftMessage: true,
});

/** Client-side check with the server's own schema, plus the needed-by date against the shopper's today. */
export function deliveryErrors(form: DeliveryForm, today: string): Partial<Record<DeliveryField, string>> {
  const errors: Partial<Record<DeliveryField, string>> = {};
  const result = DeliverySchema.safeParse(form);
  for (const issue of result.success ? [] : result.error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && (DELIVERY_FIELDS as readonly string[]).includes(field)) errors[field as DeliveryField] ??= issue.message;
  }
  if (form.neededBy && form.neededBy < today) errors.neededBy = "Choose today or a later date";
  return errors;
}

export function toValidateInput(lines: readonly CartLine[]): ValidateCartInput {
  return {
    items: lines.map((l) => ({
      productId: l.productId, sizeId: l.sizeId, colourId: l.colourId, frameTypeId: l.frameTypeId, qty: l.qty,
      photoUploadIds: l.photos.map((p) => p?.uploadId ?? null),
      shownUnitCents: previewLine(l).unitPriceCents,
    })),
  };
}

/** Personalisation without empty fields (the server says which ones are required). */
function personalisationOf(line: CartLine): Record<string, string> {
  return Object.fromEntries(Object.entries(line.personalisation).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim() !== ""));
}

export interface OrderChoices {
  readonly idempotencyKey: string;
  readonly form: DeliveryForm;
  readonly addOnCodes: readonly string[];
  readonly proofChannel: "whatsapp" | "email";
  readonly paymentMethod: "card" | "bank";
  readonly termsVersion: string;
}

export function toCreateInput(lines: readonly CartLine[], choices: OrderChoices): CreateOrderRequest {
  const { form } = choices;
  return {
    idempotencyKey: choices.idempotencyKey,
    items: lines.map((l) => ({
      productId: l.productId, sizeId: l.sizeId, colourId: l.colourId, frameTypeId: l.frameTypeId, qty: l.qty,
      photoUploadIds: l.photos.flatMap((p) => (p?.uploadId ? [p.uploadId] : [])),
      personalisation: personalisationOf(l),
      instructions: l.instructions ?? "",
    })),
    addOnCodes: [...choices.addOnCodes],
    contactName: form.contactName, phone: form.phone, address: form.address, apartment: form.apartment, city: form.city,
    district: form.district as CreateOrderRequest["district"], postalCode: form.postalCode, saveAddress: form.saveAddress,
    occasion: form.occasion, neededBy: form.neededBy, giftMessage: form.giftMessage,
    proofChannel: choices.proofChannel, paymentMethod: choices.paymentMethod, termsVersion: choices.termsVersion, acceptTerms: true,
  };
}

/** Readable text for a `validateCart` problem. */
export function problemText(problem: CartProblem): string {
  switch (problem.type) {
    case "unavailable":
      return problem.message;
    case "sold_out":
      return "This item is sold out. Remove it from your cart to continue.";
    case "not_enough_stock":
      return problem.available > 0 ? `Only ${problem.available} left. Lower the quantity to continue.` : "There are no more left. Remove this item to continue.";
    case "missing_photos":
      return `Add ${problem.missing} more photo${problem.missing === 1 ? "" : "s"}.`;
    case "price_changed":
      return `The price changed from ${formatLkr(problem.oldUnit)} to ${formatLkr(problem.newUnit)} each. The summary shows the current price.`;
  }
}

/** Price changes are a warning; everything else stops the customer at step 1. */
export const isBlocking = (problem: CartProblem): boolean => problem.type !== "price_changed";

export interface MappedErrors {
  /** The step that has the first problem (0 photos, 1 delivery, 2 payment). */
  readonly step: number;
  readonly fields: Partial<Record<DeliveryField, string>>;
  /** Messages for things that aren't a delivery field (items, payment method, terms). */
  readonly messages: readonly string[];
}

/** Maps the server's `fieldErrors` onto the form: delivery inputs get their message, the rest a summary. */
export function mapServerErrors(fieldErrors: Readonly<Record<string, readonly string[]>> | undefined, fallback: string): MappedErrors {
  const fields: Partial<Record<DeliveryField, string>> = {};
  const messages: string[] = [];
  let step = 2;
  for (const [key, list] of Object.entries(fieldErrors ?? {})) {
    const message = list[0] ?? fallback;
    if ((DELIVERY_FIELDS as readonly string[]).includes(key)) {
      fields[key as DeliveryField] = message;
      step = Math.min(step, 1);
    } else {
      messages.push(message);
      if (key.startsWith("items.")) step = 0;
    }
  }
  if (messages.length === 0 && Object.keys(fields).length === 0) messages.push(fallback);
  return { step, fields, messages };
}

/** Posts PayHere's hosted checkout form (card data is only ever entered on PayHere's page). */
export function submitPayHereForm(url: string, fields: Readonly<Record<string, string>>): void {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = url;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}
