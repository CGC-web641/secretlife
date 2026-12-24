import { z } from "zod";
import { isIsoDate } from "@/shared/colombo-date";

// Staff order workflow (prompt 09): inputs for the admin orders board and the DTOs it renders.
// Strict schemas, shared by the server actions and the forms. Client-safe.

export const ORDER_STAGES = ["awaiting_payment", "new", "designing", "proof_sent", "production", "ready_to_ship", "shipped", "cancelled"] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];

/** The production checklist; every step must be done before an order ships. */
export const PRODUCTION_STEPS = ["printed", "framed", "quality_checked", "packed"] as const;
export type ProductionStep = (typeof PRODUCTION_STEPS)[number];

/** Courier waybill numbers: upper-case letters, digits and dashes. */
export const TRACKING_PATTERN = /^[A-Z0-9-]{6,30}$/;

const orderId = z.uuid("Choose a valid order.");
const isoDate = z.string().refine(isIsoDate, "Choose a valid date.");

export const ListOrdersInput = z.strictObject({
  stage: z.enum(ORDER_STAGES),
  q: z.string().trim().max(80).optional(),
  /** Only orders needed on or before this date (YYYY-MM-DD). */
  neededBefore: isoDate.optional(),
  cursor: z.string().max(400).optional(),
  limit: z.number().int().min(1).max(100).default(20),
});
export type ListOrdersInput = z.input<typeof ListOrdersInput>;

export const OrderIdInput = z.strictObject({ orderId });
export type OrderIdInput = z.input<typeof OrderIdInput>;

/** Staff record that the customer asked for changes (e.g. on WhatsApp). */
export const RecordChangesInput = z.strictObject({
  orderId,
  note: z.string().trim().min(10, "Describe the changes (at least 10 characters).").max(1000, "Use at most 1000 characters."),
});
export type RecordChangesInput = z.input<typeof RecordChangesInput>;

/** Staff record that the customer approved (e.g. on WhatsApp), with where the approval came from. */
export const RecordApprovalInput = z.strictObject({
  orderId,
  evidenceNote: z.string().trim().min(5, "Say how the customer approved (at least 5 characters).").max(1000, "Use at most 1000 characters."),
});
export type RecordApprovalInput = z.input<typeof RecordApprovalInput>;

export const ProductionCheckInput = z.strictObject({ orderId, step: z.enum(PRODUCTION_STEPS), done: z.boolean() });
export type ProductionCheckInput = z.input<typeof ProductionCheckInput>;

export const ShipInput = z.strictObject({
  orderId,
  courier: z.string().trim().min(1, "Choose a courier.").max(60),
  tracking: z.string().trim().toUpperCase().regex(TRACKING_PATTERN, "Use 6–30 letters, digits or dashes."),
  notifyCustomer: z.boolean(),
});
export type ShipInput = z.input<typeof ShipInput>;

export const CancelOrderInput = z.strictObject({
  orderId,
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters).").max(300, "Use at most 300 characters."),
});
export type CancelOrderInput = z.input<typeof CancelOrderInput>;

export const InternalNoteInput = z.strictObject({
  orderId,
  text: z.string().trim().min(1, "Write a note.").max(2000, "Use at most 2000 characters."),
});
export type InternalNoteInput = z.input<typeof InternalNoteInput>;

export const ExportOrdersInput = z
  .strictObject({ from: isoDate, to: isoDate })
  .refine((range) => range.from <= range.to, { path: ["to"], message: "The end date must be on or after the start date." });
export type ExportOrdersInput = z.input<typeof ExportOrdersInput>;

/** One order on the board. Personal data may be masked for designers (`personalDataMasked`). */
export interface OrderCardDto {
  readonly id: string;
  readonly number: string;
  readonly stage: OrderStage;
  readonly createdAt: string;
  readonly neededBy: string | null;
  readonly occasion: string | null;
  readonly paymentMethod: "card" | "bank";
  readonly paymentStatus: string;
  readonly totalCents: number;
  readonly customerName: string;
  readonly city: string;
  readonly itemCount: number;
  readonly photoCount: number;
  readonly needsReview: boolean;
  readonly personalDataMasked: boolean;
  /** The stages this staff member may move the order to (the UI shows only these buttons). */
  readonly allowedNextStages: readonly OrderStage[];
}

export interface OrderListDto {
  readonly items: readonly OrderCardDto[];
  readonly nextCursor: string | null;
  /** Orders per stage for the tabs (with the same search applied). */
  readonly counts: Readonly<Record<OrderStage, number>>;
  /** Today in Colombo (YYYY-MM-DD), from the server clock, for "3 days left" badges. */
  readonly today: string;
}

export interface StaffOrderPhotoDto {
  readonly uploadId: string;
  readonly slot: number;
  /** Signed for 10 minutes; null when the file is gone (retention) or still processing. */
  readonly thumbUrl: string | null;
  readonly fileName: string;
}

export interface StaffOrderItemDto {
  readonly id: string;
  readonly productName: string;
  readonly kind: "personalised" | "wall_art";
  readonly sizeLabel: string;
  readonly sizeDims: string;
  readonly colourName: string | null;
  /** Null when the product offered no frame types (and on older orders). */
  readonly frameTypeName: string | null;
  readonly qty: number;
  readonly unitPriceCents: number;
  readonly personalisation: Readonly<Record<string, string>>;
  readonly instructions: string | null;
  readonly photos: readonly StaffOrderPhotoDto[];
}

export interface OrderTimelineEntryDto {
  readonly id: string;
  readonly type: string;
  readonly at: string;
  readonly actorType: string;
  /** Internal notes and recorded notes; never shown to customers. */
  readonly text: string | null;
}

/** A bank-transfer slip the customer sent. */
export interface StaffBankSlipDto {
  readonly uploadId: string;
  readonly sentAt: string;
  /** Signed for 10 minutes; null for a PDF, or when the file is gone (retention). */
  readonly thumbUrl: string | null;
}

export interface StaffOrderDto extends OrderCardDto {
  /** Newest first. Null when there is nothing to show: a card order, or personal data is masked. */
  readonly bankSlips: readonly StaffBankSlipDto[] | null;
  readonly customer: { readonly name: string; readonly email: string; readonly phone: string };
  readonly shipping: {
    readonly address: string;
    readonly apartment: string | null;
    readonly city: string;
    readonly district: string;
    readonly postalCode: string | null;
  };
  readonly items: readonly StaffOrderItemDto[];
  readonly addOns: readonly { readonly name: string; readonly priceCents: number }[];
  readonly giftMessage: string | null;
  readonly proofChannel: "whatsapp" | "email";
  readonly payment: {
    readonly subtotalCents: number;
    readonly addonsCents: number;
    readonly shippingCents: number;
    readonly discountCents: number;
    readonly totalCents: number;
  };
  readonly productionChecks: readonly { readonly step: ProductionStep; readonly done: boolean; readonly doneAt: string | null }[];
  readonly shipment: { readonly courier: string; readonly tracking: string; readonly shippedAt: string } | null;
  readonly cancelledReason: string | null;
  readonly timeline: readonly OrderTimelineEntryDto[];
  /** Couriers staff may choose when shipping (from settings). */
  readonly couriers: readonly string[];
}

export interface StageChangeDto {
  readonly orderId: string;
  readonly number: string;
  readonly stage: OrderStage;
}

export interface CancelResultDto extends StageChangeDto {
  /** The order was paid: the UI offers a refund (the owner decides). */
  readonly refundSuggested: boolean;
}

export interface PhotoDownloadDto {
  readonly files: readonly { readonly url: string; readonly fileName: string }[];
}

export interface OrdersExportDto {
  readonly fileName: string;
  readonly csv: string;
  readonly rows: number;
}

export interface OrdersOverviewDto {
  readonly counts: Readonly<Record<OrderStage, number>>;
  /** Open orders with a needed-by date, soonest first. */
  readonly deadlines: readonly {
    readonly id: string;
    readonly number: string;
    readonly customerName: string;
    readonly occasion: string | null;
    readonly stage: OrderStage;
    readonly neededBy: string;
  }[];
  /** Today in Colombo (YYYY-MM-DD), from the server clock. */
  readonly today: string;
}
