import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { StoreSettingsRepository } from "./ports";
import { SettingsRegistry } from "./setting-registry";

/** Site-security switches the request layer reads (prompt 15): CSP enforcement. */
export class SecuritySettingsReader {
  private readonly registry: SettingsRegistry;

  constructor(settings: StoreSettingsRepository) {
    this.registry = new SettingsRegistry(settings);
  }

  /** True once the owner enforces the CSP; false (report-only) by default or on a malformed value. */
  cspEnforced(db: DbOrTx): Promise<boolean> {
    return this.registry.get(db, "csp_enforce");
  }
}
