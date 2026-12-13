import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { StoreSettingsRepository } from "./ports";

/** The `upload_limits` setting key: per-purpose overrides (size, quota, URL lifetime). */
export const UPLOAD_LIMITS_KEY = "upload_limits";

/**
 * Reads the owner's upload limits for the uploads module (its `UploadLimitsSource` port). The
 * uploads module validates the value and falls back to its defaults.
 */
export class UploadSettingsReader {
  constructor(private readonly settings: StoreSettingsRepository) {}

  uploadLimits(db: DbOrTx): Promise<unknown> {
    return this.settings.getJson(db, UPLOAD_LIMITS_KEY);
  }
}
