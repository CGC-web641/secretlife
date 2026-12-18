import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Logger } from "@/server/lib/logger";
import type { DatabaseProbe, StorageProbe } from "./ports";
import type { DeepHealthReport, HealthReport } from "./schemas";

type Check = HealthReport["checks"]["database"];

export class HealthService {
  constructor(
    private readonly probe: DatabaseProbe,
    private readonly clock: Clock,
    private readonly log: Logger,
    private readonly storage?: StorageProbe,
  ) {}

  /**
   * Reports whether the app can reach its dependencies. Public (uptime monitors call it),
   * so it reveals only up/down per dependency, never error details.
   * @returns `ok` when every check passes, otherwise `degraded`. Never throws.
   */
  async check(): Promise<HealthReport> {
    const database = await this.run(this.probe, "health.database_unavailable");
    return { status: database === "ok" ? "ok" : "degraded", checks: { database }, time: this.clock.now().toISOString() };
  }

  /**
   * The deep check for an external uptime monitor: the database and object storage (R2 sentinel).
   * The route requires the CRON_SECRET bearer; the answer is still only up/down per dependency.
   * @returns `ok` when both pass, otherwise `degraded`. Never throws.
   */
  async deepCheck(): Promise<DeepHealthReport> {
    const [database, storage] = await Promise.all([
      this.run(this.probe, "health.database_unavailable"),
      this.storage ? this.run(this.storage, "health.storage_unavailable") : Promise.resolve<Check>("unavailable"),
    ]);
    const status = database === "ok" && storage === "ok" ? "ok" : "degraded";
    return { status, checks: { database, storage }, time: this.clock.now().toISOString() };
  }

  private async run(probe: { ping(): Promise<void> }, event: string): Promise<Check> {
    try {
      await probe.ping();
      return "ok";
    } catch (error) {
      this.log.error(event, { error });
      return "unavailable";
    }
  }
}
