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
  readonly paymentMethod: "card" | "cod" | "bank";
  readonly paymentStatus: string;
  readonly totalCents: number;
  readonly itemCount: number;
}

export interface OrderItemDto {
  readonly productName: string;
  readonly sizeLabel: string;
  readonly colourName: string | null;
  readonly qty: number;
  readonly unitPriceCents: number;
  readonly personalisation: Readonly<Record<string, string>>;
}

export interface CustomerOrderDetailDto extends CustomerOrderSummaryDto {
  readonly items: readonly OrderItemDto[];
  readonly timeline: readonly { readonly type: string; readonly at: string }[];
  readonly payment: {
    readonly subtotalCents: number;
    readonly addonsCents: number;
    readonly shippingCents: number;
    readonly discountCents: number;
    readonly totalCents: number;
  };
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
