import "server-only";
import { z } from "zod";
import type { DbOrTx } from "@/server/db/client";
import type { OrderSettingsSource } from "@/server/modules/orders";
import type { ProofSettings } from "@/server/modules/proofs";
import { ORDER_PHOTO_DAYS } from "@/shared/retention";
import type { StoreSettingsRepository } from "./ports";

/** Couriers staff can choose when shipping, until the owner sets `couriers`. */
export const COURIERS_DEFAULT: readonly string[] = ["Koombiyo", "Domex", "Pronto", "Prompt Xpress", "Sri Lanka Post"];
/** Photos and proofs are deleted this many days after shipping (compliance rule: 15 days at most). */
export const PHOTO_RETENTION_DAYS_DEFAULT = ORDER_PHOTO_DAYS;

/** Revisions a customer gets before the studio may charge (prompt 10). */
export const FREE_REVISIONS_DEFAULT = 2;

const Couriers = z.array(z.string().trim().min(1).max(60)).min(1).max(30);
/** Courier name → tracking page with `{tracking}` where the number goes. https only. */
const TrackingUrls = z.record(z.string().max(60), z.unknown());
const TrackingTemplate = z.string().max(300).regex(/^https:\/\/[^\s"'<>]*\{tracking\}[^\s"'<>]*$/);

/** Shipping and retention settings for the orders module (its `OrderSettingsSource` port). */
export class OrderSettingsReader implements OrderSettingsSource {
  constructor(private readonly settings: StoreSettingsRepository) {}

  async couriers(db: DbOrTx): Promise<readonly string[]> {
    const parsed = Couriers.safeParse(await this.settings.getJson(db, "couriers"));
    return parsed.success ? parsed.data : COURIERS_DEFAULT;
  }

  /**
   * The courier's tracking page for this number, from `courier_tracking_urls`, or null when the
   * owner hasn't set one for the courier (TODO(client): the couriers' tracking URLs).
   */
  async trackingUrl(db: DbOrTx, courier: string, tracking: string): Promise<string | null> {
    const parsed = TrackingUrls.safeParse(await this.settings.getJson(db, "courier_tracking_urls"));
    // Each courier's template is checked on its own: one bad entry doesn't hide the others' links.
    const template = TrackingTemplate.safeParse(parsed.success ? parsed.data[courier] : undefined);
    return template.success ? template.data.replace("{tracking}", encodeURIComponent(tracking)) : null;
  }

  async photoRetentionDays(db: DbOrTx): Promise<number> {
    const days = (await this.settings.getIntegers(db, ["retention_days_photos"])).get("retention_days_photos");
    return days !== undefined && days >= 1 && days <= ORDER_PHOTO_DAYS ? days : PHOTO_RETENTION_DAYS_DEFAULT;
  }
}

/** The proofs module's `ProofSettings` port. */
export class ProofSettingsReader implements ProofSettings {
  constructor(private readonly settings: StoreSettingsRepository) {}

  /** `free_revisions` (0–20), default 2. */
  async freeRevisions(db: DbOrTx): Promise<number> {
    const value = (await this.settings.getIntegers(db, ["free_revisions"])).get("free_revisions");
    return value !== undefined && value >= 0 && value <= 20 ? value : FREE_REVISIONS_DEFAULT;
  }
}
