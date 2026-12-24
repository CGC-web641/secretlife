import "server-only";
import { z } from "zod";
import { PageParamsSchema } from "@/server/lib/pagination";
import type { OrderStage } from "./ports";

export const OrderNumberInput = z.strictObject({ number: z.string().trim().regex(/^SL[0-9]{1,10}$/, "That isn't an order number.") });
export const MyOrdersInput = PageParamsSchema;

export interface CustomerOrderSummaryDto {
  readonly number: string;
  readonly placedAt: string;
  readonly stage: OrderStage;
  readonly paymentMethod: "card" | "bank";
  readonly paymentStatus: string;
  readonly totalCents: number;
  readonly itemCount: number;
}

export interface OrderItemDto {
  readonly productName: string;
  readonly sizeLabel: string;
  readonly colourName: string | null;
  /** Null when the product offered no frame types (and on older orders). */
  readonly frameTypeName: string | null;
  readonly qty: number;
  readonly unitPriceCents: number;
  readonly personalisation: Readonly<Record<string, string>>;
}

export interface CustomerOrderItemDto extends OrderItemDto {
  /** The customer's own photos: thumbnails signed for 10 minutes (null once deleted). */
  readonly photos: readonly { readonly slot: number; readonly thumbUrl: string | null }[];
}

export interface CustomerOrderDetailDto extends CustomerOrderSummaryDto {
  readonly items: readonly CustomerOrderItemDto[];
  readonly timeline: readonly { readonly type: string; readonly at: string }[];
  readonly payment: {
    readonly subtotalCents: number;
    readonly addonsCents: number;
    readonly shippingCents: number;
    readonly discountCents: number;
    readonly totalCents: number;
  };
  /** When shipped: courier, waybill and the courier's tracking page when one is configured. */
  readonly shipment: { readonly courier: string; readonly tracking: string; readonly shippedAt: string; readonly trackingUrl: string | null } | null;
  /** Masked: the street line and phone are partly hidden (the page can be seen over a shoulder). */
  readonly delivery: {
    readonly name: string;
    readonly phone: string;
    readonly address: string;
    readonly apartment: string | null;
    readonly city: string;
    readonly district: string;
    readonly postalCode: string | null;
  };
}
