import "server-only";
import type { CacheInvalidator } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import { DrizzleAddOnRepository, DrizzleFrameColourRepository, DrizzleFrameSizeRepository } from "./infra/drizzle-option.repositories";
import { DrizzleStoreSettingsRepository } from "./infra/drizzle-store-settings.repository";
import type { OptionUsage } from "./ports";
import { StoreOptionsService, type StaffGuard } from "./store-options.service";
import { CheckoutSettingsReader } from "./checkout-settings";
import { UploadSettingsReader } from "./upload-settings";
import { OrderSettingsReader, ProofSettingsReader } from "./order-settings";
import { NotificationSettingsReader, NotificationSettingsService } from "./notification-settings";

// Public surface of the settings module (prompt 04: store options and delivery settings).
export { DELIVERY_DEFAULTS, OPTIONS_CHANGED, StoreOptionsService, type StaffGuard } from "./store-options.service";
export type { OptionUsage } from "./ports";
export { BANK_DETAILS_DEFAULT, CHECKOUT_DEFAULTS } from "./checkout-settings";
export { NOTIFICATION_DEFAULTS, NotificationSettingsReader, NotificationSettingsService } from "./notification-settings";
export { COURIERS_DEFAULT, FREE_REVISIONS_DEFAULT, PHOTO_RETENTION_DAYS_DEFAULT } from "./order-settings";
export type * from "./types";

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
  /** The owner's message settings page. */
  readonly notifications: NotificationSettingsService;
  /** The notifications module's `NotificationSettingsSource` port. */
  readonly forNotifications: NotificationSettingsReader;
}

export interface SettingsModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly cache: CacheInvalidator;
  readonly guard: StaffGuard;
  /** From the catalog module (it owns the product tables). */
  readonly optionUsage: OptionUsage;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createSettingsModule(deps: SettingsModuleDeps): SettingsServices {
  const settings = new DrizzleStoreSettingsRepository();
  const options = new StoreOptionsService(
    extendDeps(deps, {
      sizes: new DrizzleFrameSizeRepository(),
      colours: new DrizzleFrameColourRepository(),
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
    notifications: new NotificationSettingsService(extendDeps(deps, { settings, reader: forNotifications })),
    forNotifications,
  };
}
