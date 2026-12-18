import "server-only";
import type { ResultCache } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import { extendDeps } from "@/server/lib/lazy-deps";
import { DashboardService } from "./dashboard.service";
import { DrizzleDashboardQueries } from "./infra/drizzle-dashboard.queries";
import type { DashboardGuard, OrderThumbnails } from "./ports";

// Public surface of the dashboard module (prompt 13): the admin overview read model.
export { DEADLINE_WINDOW_DAYS, DashboardService } from "./dashboard.service";
export { DASHBOARD_CACHE_TAG } from "@/shared/schemas/dashboard";
export type { DashboardGuard, OrderThumbnails } from "./ports";

export interface DashboardServices {
  readonly overview: DashboardService;
}

export interface DashboardModuleDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly resultCache: ResultCache;
  readonly guard: DashboardGuard;
  /** From the uploads module. */
  readonly thumbnails: OrderThumbnails;
}

export function createDashboardModule(deps: DashboardModuleDeps): DashboardServices {
  return { overview: new DashboardService(extendDeps(deps, { queries: new DrizzleDashboardQueries() })) };
}
