import "server-only";
import { ValidationError } from "@/server/lib/errors";
import { addDaysToIsoDate, colomboDayStart, daysBetweenIsoDates, toColomboDate } from "@/server/lib/time";
import { MAX_DASHBOARD_DAYS, type DashboardPeriodDto, type DashboardRange } from "@/shared/schemas/dashboard";

/** A half-open UTC window `[from, to)` covering whole Colombo days. */
export interface InstantRange {
  readonly from: Date;
  readonly to: Date;
}

/** The reporting period: Colombo dates for display, UTC instants for queries. */
export interface Period {
  readonly dto: DashboardPeriodDto;
  readonly current: InstantRange;
  readonly previous: InstantRange;
  /** Every Colombo date in the period, oldest first (the chart's x axis). */
  readonly dates: readonly string[];
}

const RANGE_DAYS: Readonly<Record<Exclude<DashboardRange, "month" | "custom">, number>> = { "7d": 7, "30d": 30 };

/** The first and last Colombo date of a range ending today. */
function bounds(range: DashboardRange, today: string, custom: { readonly from?: string | undefined; readonly to?: string | undefined }): { from: string; to: string } {
  if (range === "custom") {
    if (!custom.from || !custom.to) throw new ValidationError(undefined, { from: ["Choose both dates."] });
    return { from: custom.from, to: custom.to };
  }
  if (range === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: addDaysToIsoDate(today, 1 - RANGE_DAYS[range]), to: today };
}

const instants = (from: string, to: string): InstantRange => ({ from: colomboDayStart(from), to: colomboDayStart(addDaysToIsoDate(to, 1)) });

/**
 * Resolves the requested range at `now`: last 7 or 30 Colombo days including today, this month
 * so far, or a custom span (both ends inclusive, at most a year). The previous period is the same
 * number of days immediately before.
 * @throws ValidationError for a reversed or over-long custom range.
 */
export function resolvePeriod(input: { readonly range: DashboardRange; readonly from?: string | undefined; readonly to?: string | undefined }, now: Date): Period {
  const today = toColomboDate(now);
  const { from, to } = bounds(input.range, today, input);
  const days = daysBetweenIsoDates(from, to) + 1;
  if (days < 1) throw new ValidationError(undefined, { to: ["The end date must be on or after the start date."] });
  if (days > MAX_DASHBOARD_DAYS) throw new ValidationError(undefined, { to: [`Choose at most ${MAX_DASHBOARD_DAYS} days.`] });
  const previousTo = addDaysToIsoDate(from, -1);
  const previousFrom = addDaysToIsoDate(from, -days);
  return {
    dto: { range: input.range, from, to, previousFrom, previousTo, days },
    current: instants(from, to),
    previous: instants(previousFrom, previousTo),
    dates: Array.from({ length: days }, (_, i) => addDaysToIsoDate(from, i)),
  };
}

/** Percentage change, rounded to one decimal; null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** One-decimal percentages of `counts` that add up to exactly 100 (largest remainder). */
export function sharesOf(counts: readonly number[]): number[] {
  const total = counts.reduce((a, n) => a + n, 0);
  if (total === 0) return counts.map(() => 0);
  const tenths = counts.map((n) => (n * 1000) / total);
  const floors = tenths.map(Math.floor);
  let left = 1000 - floors.reduce((a, n) => a + n, 0);
  const order = tenths.map((t, i) => ({ i, rest: t - Math.floor(t) })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    left -= 1;
  }
  return floors.map((n) => n / 10);
}

/** A ratio as a one-decimal percentage; null when the denominator is zero. */
export function ratePct(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.round((part / whole) * 1000) / 10;
}
