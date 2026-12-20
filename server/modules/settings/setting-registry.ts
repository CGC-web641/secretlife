import "server-only";
import type { DbOrTx } from "@/server/db/client";
import { SECTION_KEYS, SETTING_KEYS, SETTING_SCHEMAS, type SettingKey, type SettingValue, type SettingsSection, type SettingsValues } from "@/shared/schemas/settings";
import { BANK_DETAILS_DEFAULT, CHECKOUT_DEFAULTS, UNPAID_EXPIRY_DEFAULTS } from "./checkout-settings";
import { CAMPAIGN_DAILY_LIMIT_DEFAULT, NOTIFICATION_DEFAULTS } from "./notification-settings";
import { COURIERS_DEFAULT, FREE_REVISIONS_DEFAULT, PHOTO_RETENTION_DAYS_DEFAULT } from "./order-settings";
import type { StoreSettingsRepository } from "./ports";
import { DELIVERY_DEFAULTS } from "./store-options.service";

/** TODO(client): the shop's trading name as it should appear in titles and emails. */
export const SHOP_NAME_DEFAULT = "Secret Life";

/** What each key holds until the owner sets it (also the fallback for a malformed stored value). */
export const SETTING_DEFAULTS: { readonly [K in SettingKey]: SettingValue<K> } = {
  shop_name: SHOP_NAME_DEFAULT,
  support_email: NOTIFICATION_DEFAULTS.supportEmail,
  whatsapp_number: NOTIFICATION_DEFAULTS.whatsappNumber,
  google_review_url: NOTIFICATION_DEFAULTS.googleReviewUrl,
  social_links: { instagram: null, facebook: null, tiktok: null, youtube: null },
  hero_banners: [],
  promo_popup: { enabled: false, kind: "new_arrivals", imageUploadId: null, alt: "", buttonLabel: "New arrivals", note: "" },
  special_offer: { eyebrow: "Limited time", title: "Special offers", text: "", imageUploadId: null },
  // Real feedback only, so there is none until the owner adds it (compliance rule: no invented reviews).
  customer_reviews: [],
  bank_transfer_enabled: CHECKOUT_DEFAULTS.bankTransferEnabled,
  bank_transfer_details: { ...BANK_DETAILS_DEFAULT },
  delivery_fee_cents: DELIVERY_DEFAULTS.feeCents,
  free_delivery_threshold_cents: DELIVERY_DEFAULTS.freeThresholdCents,
  unpaid_expiry_hours_card: UNPAID_EXPIRY_DEFAULTS.card,
  unpaid_expiry_hours_bank: UNPAID_EXPIRY_DEFAULTS.bank,
  free_revisions: FREE_REVISIONS_DEFAULT,
  retention_days_photos: PHOTO_RETENTION_DAYS_DEFAULT,
  couriers: [...COURIERS_DEFAULT],
  courier_tracking_urls: {},
  quiet_hours_enabled: NOTIFICATION_DEFAULTS.quietHoursEnabled,
  campaign_daily_limit: CAMPAIGN_DAILY_LIMIT_DEFAULT,
  // Report-only until a week of clean CSP reports (SEC-3.1); the owner switches it on.
  csp_enforce: false,
};

/** `settings.value` is NOT NULL: an optional link that is switched off is stored as "". */
const NONE = "";

export const isSettingKey = (key: string): key is SettingKey => (SETTING_KEYS as readonly string[]).includes(key);
export const sectionOf = (key: SettingKey): SettingsSection =>
  (Object.keys(SECTION_KEYS) as SettingsSection[]).find((section) => SECTION_KEYS[section].includes(key)) ?? "store";

/** The JSON stored for a validated value. */
export const toStored = (value: unknown): unknown => (value === null ? NONE : value);

/**
 * Typed access to the `settings` table through the per-key schemas: a missing or malformed value
 * reads as the key's default, so a bad row can never break checkout.
 */
export class SettingsRegistry {
  constructor(private readonly settings: StoreSettingsRepository) {}

  async get<K extends SettingKey>(db: DbOrTx, key: K): Promise<SettingValue<K>> {
    const raw = await this.settings.getJson(db, key);
    if (raw === null) return SETTING_DEFAULTS[key];
    const parsed = SETTING_SCHEMAS[key].safeParse(raw);
    return parsed.success ? (parsed.data as SettingValue<K>) : SETTING_DEFAULTS[key];
  }

  async getMany(db: DbOrTx, keys: readonly SettingKey[]): Promise<Partial<SettingsValues>> {
    const values = await Promise.all(keys.map((key) => this.get(db, key)));
    // Each value was read through its own key's schema, so the pairs match SettingsValues.
    return Object.fromEntries(keys.map((key, i) => [key, values[i]])) as Partial<SettingsValues>;
  }
}
