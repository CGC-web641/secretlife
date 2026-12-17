import "server-only";
import type { ResultCache } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import { addDaysToIsoDate, daysBetweenIsoDates, toColomboDate } from "@/server/lib/time";
import { parseInput } from "@/server/lib/validation";
import { DASHBOARD_CACHE_TAG, DashboardInput, type DashboardOverviewDto } from "@/shared/schemas/dashboard";
import { ORDER_STAGES, type OrderStage } from "@/shared/schemas/orders";
import { percentChange, ratePct, resolvePeriod, sharesOf, type Period } from "./domain/period";
import type { DashboardGuard, DashboardQueries, OrderThumbnails } from "./ports";

/** Bump when the DTO changes shape, so cached entries from older code are not read. */
const CACHE_VERSION = "1";
const CACHE_SECONDS = 60;
/** Deadlines shown: due within this many days (late ones included). */
export const DEADLINE_WINDOW_DAYS = 14;
const DEADLINE_LIMIT = 20;
const TOP_PRODUCTS = 5;
const LATEST_UPLOADS = 12;

export interface DashboardDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly guard: DashboardGuard;
  readonly queries: DashboardQueries;
  readonly thumbnails: OrderThumbnails;
  readonly resultCache: ResultCache;
}

type Financial = Pick<DashboardOverviewDto, "revenue" | "paidOrders" | "averageOrderCents" | "salesByDay" | "paymentMix" | "conversion" | "customers">;
type Operations = Omit<DashboardOverviewDto, keyof Financial | "period" | "today" | "generatedAt">;

const NO_FINANCIALS: Financial = { revenue: null, paidOrders: null, averageOrderCents: null, salesByDay: null, paymentMix: null, conversion: null, customers: null };

/** The admin overview (prompt 13): read-only KPIs, pipeline, deadlines and recent uploads. */
export class DashboardService {
  constructor(private readonly d: DashboardDeps) {}

  /**
   * Owner or designer. Designers get the studio widgets only: every financial field is null and
   * top products carry no revenue. Cached for 60 s per role and period.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (bad range).
   */
  async overview(rc: RequestContext, raw: unknown): Promise<DashboardOverviewDto> {
    const { role } = await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(DashboardInput, raw ?? {});
    const now = this.d.clock.now();
    const period = resolvePeriod(input, now);
    const key = ["dashboard", `v${CACHE_VERSION}`, role, period.dto.range, period.dto.from, period.dto.to];
    return this.d.resultCache.remember({ key, tags: [DASHBOARD_CACHE_TAG], ttlSeconds: CACHE_SECONDS }, () => this.compute(role, period, now));
  }

  private async compute(role: AdminRole, period: Period, now: Date): Promise<DashboardOverviewDto> {
    const today = toColomboDate(now);
    const [operations, financial] = await Promise.all([
      this.operations(role, period, today),
      role === "owner" ? this.financial(period) : Promise.resolve(NO_FINANCIALS),
    ]);
    return { period: period.dto, today, generatedAt: now.toISOString(), ...financial, ...operations };
  }

  private async operations(role: AdminRole, period: Period, today: string): Promise<Operations> {
    const { db, queries } = this.d;
    const [counts, shipped, due, uploads, top] = await Promise.all([
      queries.stageCounts(db),
      queries.shippedCount(db, period.current),
      queries.deadlines(db, addDaysToIsoDate(today, DEADLINE_WINDOW_DAYS), DEADLINE_LIMIT),
      queries.latestUploads(db, LATEST_UPLOADS),
      queries.topProducts(db, period.current, TOP_PRODUCTS),
    ]);
    const pipeline = Object.fromEntries(ORDER_STAGES.map((stage) => [stage, counts[stage] ?? 0])) as Record<OrderStage, number>;
    const latestUploads = await Promise.all(uploads.map(async ({ uploadId, ...row }) => ({
      ...row,
      thumbUrl: await this.d.thumbnails.signOrderFile({ uploadId, orderId: row.orderId, variant: "thumb" }),
    })));
    return {
      pipeline,
      shippedThisPeriod: shipped,
      deadlines: due.map((row) => ({ ...row, daysLeft: daysBetweenIsoDates(today, row.neededBy) })),
      latestUploads,
      topProducts: top.map((p) => ({ ...p, revenueCents: role === "owner" ? p.revenueCents : null })),
    };
  }

  private async financial(period: Period): Promise<Financial> {
    const { db, queries } = this.d;
    const [now, before, daily, mix, conversion, people] = await Promise.all([
      queries.salesTotals(db, period.current),
      queries.salesTotals(db, period.previous),
      queries.dailySales(db, period.current),
      queries.paymentMix(db, period.current),
      queries.conversion(db, period.current),
      queries.customerCounts(db, period.current),
    ]);
    const revenue = now.grossCents - now.refundCents;
    const previousRevenue = before.grossCents - before.refundCents;
    const byDate = new Map(daily.map((row) => [row.date, row.cents]));
    const shares = sharesOf(mix.map((m) => m.orders));
    return {
      revenue: { current: revenue, previous: previousRevenue, changePct: percentChange(revenue, previousRevenue) },
      paidOrders: { current: now.paidOrders, previous: before.paidOrders, changePct: percentChange(now.paidOrders, before.paidOrders) },
      averageOrderCents: now.paidOrders === 0 ? null : Math.round(revenue / now.paidOrders),
      salesByDay: period.dates.map((date) => ({ date, cents: byDate.get(date) ?? 0 })),
      paymentMix: mix.map((m, i) => ({ ...m, sharePct: shares[i] ?? 0 })),
      conversion,
      customers: {
        signups: people.signups,
        verifiedRatePct: ratePct(people.verified, people.signups),
        repeatSharePct: ratePct(people.repeatCustomers, people.payingCustomers),
      },
    };
  }
}
