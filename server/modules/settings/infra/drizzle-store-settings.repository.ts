import "server-only";
import { eq, inArray } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { settings } from "@/server/db/schema";
import type { StoreSettingsRepository } from "../ports";

export class DrizzleStoreSettingsRepository implements StoreSettingsRepository {
  /** Integer settings by key; keys that are missing or not whole numbers are left out. */
  async getIntegers(db: DbOrTx, keys: readonly string[]): Promise<Map<string, number>> {
    if (keys.length === 0) return new Map();
    const rows = await db.select({ key: settings.key, value: settings.value }).from(settings).where(inArray(settings.key, [...keys]));
    return new Map(rows.flatMap((row) => (Number.isSafeInteger(row.value) ? [[row.key, row.value as number] as const] : [])));
  }

  async getJson(db: DbOrTx, key: string): Promise<unknown> {
    const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key));
    return row?.value ?? null;
  }

  async setJson(tx: Tx, key: string, value: unknown, meta: { readonly now: Date; readonly by: string | null }): Promise<void> {
    await tx.insert(settings).values({ key, value, updatedAt: meta.now, updatedBy: meta.by })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: meta.now, updatedBy: meta.by } });
  }
}
