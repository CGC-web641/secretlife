import { z } from "zod";
import { isIsoDate } from "@/shared/colombo-date";
import type { PaymentMethod } from "./checkout";
import type { OrderStage } from "./orders";

// The admin overview (prompt 13). Client-safe: input schema and DTOs only.

/** Cache tag of the overview: order and payment writes purge it (prompt 13). */
export const DASHBOARD_CACHE_TAG = "dashboard";
/** For a server action's `invalidates`: the write changes the overview's figures. */
export const INVALIDATES_DASHBOARD: readonly string[] = [DASHBOARD_CACHE_TAG];
/** For writes that can also take or return wall art stock: the shop shows the new quantity (ADR 0033). */
export const INVALIDATES_ORDER_STOCK: readonly string[] = [DASHBOARD_CACHE_TAG, "catalog"];

export const DASHBOARD_RANGES = ["7d", "30d", "month", "custom"] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

/** The longest custom period, in days (one year, leap day included). */
export const MAX_DASHBOARD_DAYS = 366;

const isoDate = z.string().refine(isIsoDate, "Choose a valid date.");

export const DashboardInput = z
  .strictObject({
    range: z.enum(DASHBOARD_RANGES).default("7d"),
    /** Custom range only: Colombo calendar dates, both inclusive. */
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .superRefine((input, ctx) => {
    if (input.range !== "custom") return;
    if (!input.from || !input.to) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "Choose both dates." });
      return;
    }
    if (input.from > input.to) ctx.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date." });
  });
export type DashboardInput = z.input<typeof DashboardInput>;

/** A value for the period and the one before it (same length). */
export interface ComparisonDto {
  readonly current: number;
  readonly previous: number;
  /** Percentage change, one decimal; null when the previous period is zero. */
  readonly changePct: number | null;
}

export interface DailySalesDto {
  /** Colombo calendar date, YYYY-MM-DD. */
  readonly date: string;
  /** Net sales that day (paid orders minus refunds), in cents. */
  readonly cents: number;
}

export interface TopProductDto {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  /** Null for designers. */
  readonly revenueCents: number | null;
}

export interface PaymentShareDto {
  readonly method: PaymentMethod;
  readonly orders: number;
  /** Share of paid orders, one decimal; the shares add up to 100. */
  readonly sharePct: number;
}

export interface ConversionDto {
  /** Card orders created in the period, and how many of them are paid. */
  readonly cardCreated: number;
  readonly cardPaid: number;
  /** Orders created in the period that lapsed unpaid. */
  readonly expired: number;
}

export interface CustomerKpisDto {
  /** Accounts created in the period. */
  readonly signups: number;
  /** Share of those that verified their email, one decimal; null with no sign-ups. */
  readonly verifiedRatePct: number | null;
  /** Of customers with a paid order (all time), the share with two or more; null with none. */
  readonly repeatSharePct: number | null;
}

export interface DeadlineDto {
  readonly orderId: string;
  readonly number: string;
  readonly customerName: string;
  readonly occasion: string | null;
  readonly stage: OrderStage;
  readonly neededBy: string;
  /** Negative when late. */
  readonly daysLeft: number;
}

export interface UploadThumbDto {
  readonly orderId: string;
  readonly number: string;
  readonly stage: OrderStage;
  readonly slot: number;
  /** Short-lived signed link; null when the file is gone. */
  readonly thumbUrl: string | null;
}

export interface DashboardPeriodDto {
  readonly range: DashboardRange;
  /** Colombo dates, both inclusive. */
  readonly from: string;
  readonly to: string;
  readonly previousFrom: string;
  readonly previousTo: string;
  readonly days: number;
}

/**
 * The overview. Financial fields (revenue, paid orders, AOV, sales chart, payment mix,
 * conversion, customer KPIs, product revenue) are null for designers.
 */
export interface DashboardOverviewDto {
  readonly period: DashboardPeriodDto;
  readonly today: string;
  /** ISO timestamp the figures were computed at (they are cached for up to 60 s). */
  readonly generatedAt: string;
  readonly revenue: ComparisonDto | null;
  readonly paidOrders: ComparisonDto | null;
  readonly averageOrderCents: number | null;
  readonly salesByDay: readonly DailySalesDto[] | null;
  readonly paymentMix: readonly PaymentShareDto[] | null;
  readonly conversion: ConversionDto | null;
  readonly customers: CustomerKpisDto | null;
  readonly topProducts: readonly TopProductDto[];
  readonly pipeline: Readonly<Record<OrderStage, number>>;
  readonly shippedThisPeriod: number;
  readonly deadlines: readonly DeadlineDto[];
  readonly latestUploads: readonly UploadThumbDto[];
}

/** Bot-protection counters for the Overview's Security tiles (prompt 17). */
export interface SecurityTotalsDto {
  /** Requests turned away by a rate limit in the last 24 hours. */
  readonly rateLimited24h: number;
  /** Verification and reset codes emailed in the last hour. */
  readonly otpSentLastHour: number;
}
