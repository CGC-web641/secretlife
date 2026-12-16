import "server-only";
import type { DashboardQueries } from "../ports";
import { deadlines, latestUploads, shippedCount, stageCounts } from "./operations.queries";
import { conversion, customerCounts, dailySales, paymentMix, salesTotals, topProducts } from "./sales.queries";

/**
 * The dashboard read model on Drizzle. The prompt's `dashboard/queries.ts`: split into sales and
 * studio query files to keep each small. Reads only; never writes.
 */
export class DrizzleDashboardQueries implements DashboardQueries {
  readonly salesTotals = salesTotals;
  readonly dailySales = dailySales;
  readonly topProducts = topProducts;
  readonly paymentMix = paymentMix;
  readonly conversion = conversion;
  readonly customerCounts = customerCounts;
  readonly stageCounts = stageCounts;
  readonly shippedCount = shippedCount;
  readonly deadlines = deadlines;
  readonly latestUploads = latestUploads;
}
