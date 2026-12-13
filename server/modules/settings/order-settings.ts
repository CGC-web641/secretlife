import "server-only";
import { z } from "zod";
import type { DbOrTx } from "@/server/db/client";
import type { OrderSettingsSource } from "@/server/modules/orders";
import type { StoreSettingsRepository } from "./ports";

/** Couriers staff can choose when shipping, until the owner sets `couriers`. */
export const COURIERS_DEFAULT: readonly string[] = ["Koombiyo", "Domex", "Pronto", "Prompt Xpress", "Sri Lanka Post"];
/** Photos and proofs are deleted this many days after shipping (compliance rule: 90 days). */
export const PHOTO_RETENTION_DAYS_DEFAULT = 90;

const Couriers = z.array(z.string().trim().min(1).max(60)).min(1).max(30);

/** Shipping and retention settings for the orders module (its `OrderSettingsSource` port). */
export class OrderSettingsReader implements OrderSettingsSource {
  constructor(private readonly settings: StoreSettingsRepository) {}

  async couriers(db: DbOrTx): Promise<readonly string[]> {
    const parsed = Couriers.safeParse(await this.settings.getJson(db, "couriers"));
    return parsed.success ? parsed.data : COURIERS_DEFAULT;
  }

  async photoRetentionDays(db: DbOrTx): Promise<number> {
    const days = (await this.settings.getIntegers(db, ["retention_days_photos"])).get("retention_days_photos");
    return days !== undefined && days >= 1 && days <= 3650 ? days : PHOTO_RETENTION_DAYS_DEFAULT;
  }
}
