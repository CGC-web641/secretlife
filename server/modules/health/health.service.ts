import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Logger } from "@/server/lib/logger";
import type { DatabaseProbe } from "./ports";
import type { HealthReport } from "./schemas";

export class HealthService {
  constructor(
    private readonly probe: DatabaseProbe,
    private readonly clock: Clock,
    private readonly log: Logger,
  ) {}

  /**
   * Reports whether the app can reach its dependencies. Public (uptime monitors call it),
   * so it reveals only up/down per dependency, never error details.
   * @returns `ok` when every check passes, otherwise `degraded`. Never throws.
   */
  async check(): Promise<HealthReport> {
    let database: HealthReport["checks"]["database"] = "ok";
    try {
      await this.probe.ping();
    } catch (error) {
      database = "unavailable";
      this.log.error("health.database_unavailable", { error });
    }
    return {
      status: database === "ok" ? "ok" : "degraded",
      checks: { database },
      time: this.clock.now().toISOString(),
    };
  }
}
