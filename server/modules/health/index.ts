import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { ObjectStore } from "@/server/adapters/storage/types";
import type { Db } from "@/server/db/client";
import type { Logger } from "@/server/lib/logger";
import { HealthService } from "./health.service";
import { DrizzleDatabaseProbe } from "./infra/drizzle-database-probe";
import { SentinelStorageProbe } from "./infra/sentinel-storage-probe";

// Public surface of the health module. Other code imports only from here.
export { HealthService } from "./health.service";
export type { DatabaseProbe, StorageProbe } from "./ports";
export type { DeepHealthReport, HealthReport } from "./schemas";

export interface HealthModuleDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly log: Logger;
  /** Read only when the deep check runs. */
  readonly storage: Pick<ObjectStore, "head" | "put">;
  readonly storagePrefix: string;
}

/** Wiring for the composition root. */
export function createHealthModule(deps: HealthModuleDeps): { readonly health: HealthService } {
  return { health: new HealthService(new DrizzleDatabaseProbe(deps.db), deps.clock, deps.log, new SentinelStorageProbe(deps)) };
}
