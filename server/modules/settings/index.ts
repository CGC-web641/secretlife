import "server-only";
import type { CacheInvalidator } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import { DrizzleAddOnRepository, DrizzleFrameColourRepository, DrizzleFrameSizeRepository, DrizzleFrameTypeRepository } from "./infra/drizzle-option.repositories";
import { DrizzleStoreSettingsRepository } from "./infra/drizzle-store-settings.repository";
import type { CatalogImageUrls, OptionUsage } from "./ports";
import { StoreOptionsService } from "./store-options.service";
import { CheckoutSettingsReader } from "./checkout-settings";
import { UploadSettingsReader } from "./upload-settings";
import { OrderSettingsReader, ProofSettingsReader } from "./order-settings";
import { NotificationSettingsReader } from "./notification-settings";
import { StoreSettingsService, type RoleGuard } from "./store-settings.service";
import { HomeContentService } from "./home-content.service";
import { SeoSettingsReader } from "./seo-settings";
import { SecuritySettingsReader } from "./security-settings";

// Public surface of the settings module (prompt 04: store options and delivery settings).
export { DELIVERY_DEFAULTS, OPTIONS_CHANGED, StoreOptionsService, type StaffGuard } from "./store-options.service";
export type { CatalogImageUrls, OptionUsage } from "./ports";
export { BANK_DETAILS_DEFAULT, CHECKOUT_DEFAULTS } from "./checkout-settings";
export { NOTIFICATION_DEFAULTS, NotificationSettingsReader } from "./notification-settings";
export { COURIERS_DEFAULT, FREE_REVISIONS_DEFAULT, PHOTO_RETENTION_DAYS_DEFAULT } from "./order-settings";
export type * from "./types";
export { SETTING_DEFAULTS, SHOP_NAME_DEFAULT } from "./setting-registry";
export { maskAccountNumber, StoreSettingsService, type RoleGuard } from "./store-settings.service";
export { UNPAID_EXPIRY_DEFAULTS } from "./checkout-settings";
export { SeoSettingsReader, type SeoSettingsDto } from "./seo-settings";
export { SecuritySettingsReader } from "./security-settings";

export interface SettingsServices {
  readonly options: StoreOptionsService;
  /** The uploads module's `UploadLimitsSource` port. */
  readonly uploads: UploadSettingsReader;
  /** The checkout module's `CheckoutSettingsSource` port. */
  readonly forCheckout: CheckoutSettingsReader;
  /** The orders module's `OrderSettingsSource` port (couriers, photo retention). */
  readonly forOrders: OrderSettingsReader;
  /** The proofs module's `ProofSettings` port (free revisions). */
  readonly forProofs: ProofSettingsReader;
  /** The notifications module's `NotificationSettingsSource` port. */
  readonly forNotifications: NotificationSettingsReader;
  /** The seo module's `SeoSettingsSource` port (shop name, contact, social profiles; prompt 14). */
  readonly forSeo: SeoSettingsReader;
  /** Site-security switches read by the request layer (CSP enforcement; prompt 15). */
  readonly forSecurity: SecuritySettingsReader;
  /** The home page's offers panel and customer comments (public read). */
  readonly home: HomeContentService;
  /** The owner's consolidated Settings area (prompt 13). */
  readonly store: StoreSettingsService;
}

export interface SettingsModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly cache: CacheInvalidator;
  readonly guard: RoleGuard;
  /** ADMIN_ALERT_EMAIL (shown as configured or not on the settings page). */
  readonly alertEmail: string | null;
  /** From the catalog module (it owns the product tables). */
  readonly optionUsage: OptionUsage;
  /** From the uploads module (it owns the files). */
  readonly images: CatalogImageUrls;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createSettingsModule(deps: SettingsModuleDeps): SettingsServices {
  const settings = new DrizzleStoreSettingsRepository();
  const options = new StoreOptionsService(
    extendDeps(deps, {
      sizes: new DrizzleFrameSizeRepository(),
      colours: new DrizzleFrameColourRepository(),
      frameTypes: new DrizzleFrameTypeRepository(),
      addOns: new DrizzleAddOnRepository(),
      settings,
      get usage() {
        return deps.optionUsage;
      },
    }),
  );
  const forCheckout = new CheckoutSettingsReader(settings);
  const forProofs = new ProofSettingsReader(settings);
  const forNotifications = new NotificationSettingsReader({ settings, checkout: forCheckout, proofs: forProofs });
  return {
    options, uploads: new UploadSettingsReader(settings), forCheckout, forOrders: new OrderSettingsReader(settings), forProofs,
    forNotifications,
    forSeo: new SeoSettingsReader(settings),
    forSecurity: new SecuritySettingsReader(settings),
    home: new HomeContentService(extendDeps(deps, { settings })),
    store: new StoreSettingsService(extendDeps(deps, { settings })),
  };
}
