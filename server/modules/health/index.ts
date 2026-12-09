import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Db } from "@/server/db/client";
import type { Logger } from "@/server/lib/logger";
import { HealthService } from "./health.service";
import { DrizzleDatabaseProbe } from "./infra/drizzle-database-probe";

// Public surface of the health module. Other code imports only from here.
export { HealthService } from "./health.service";
export type { DatabaseProbe } from "./ports";
export type { HealthReport } from "./schemas";

/** Wiring for the composition root. */
export function createHealthModule(deps: { readonly db: Db; readonly clock: Clock; readonly log: Logger }): {
  readonly health: HealthService;
} {
  return { health: new HealthService(new DrizzleDatabaseProbe(deps.db), deps.clock, deps.log) };
}
