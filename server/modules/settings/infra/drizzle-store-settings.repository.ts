import "server-only";
import { inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { settings } from "@/server/db/schema";
import type { StoreSettingsRepository } from "../ports";

export class DrizzleStoreSettingsRepository implements StoreSettingsRepository {
  /** Integer settings by key; keys that are missing or not whole numbers are left out. */
  async getIntegers(db: DbOrTx, keys: readonly string[]): Promise<Map<string, number>> {
    if (keys.length === 0) return new Map();
    const rows = await db.select({ key: settings.key, value: settings.value }).from(settings).where(inArray(settings.key, [...keys]));
    return new Map(rows.flatMap((row) => (Number.isSafeInteger(row.value) ? [[row.key, row.value as number] as const] : [])));
  }
}
