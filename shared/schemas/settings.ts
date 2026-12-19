import { z } from "zod";
import { ORDER_PHOTO_DAYS } from "@/shared/retention";
import { PhoneInput } from "./checkout";

// The owner's Settings area (prompt 13): one Zod schema per settings key. Client-safe, so the
// forms validate with the same rules the server enforces.

export const SETTINGS_SECTIONS = ["store", "checkout", "studio", "notifications", "security"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const HTTPS = /^https:\/\/[^\s"'<>]+$/;
/** An https link, or "" for none (stored as null). */
const optionalHttpsUrl = z
  .string()
  .trim()
  .max(300, "Use at most 300 characters.")
  .refine((v) => v === "" || HTTPS.test(v), "Use an https:// link, or leave it empty.")
  .transform((v) => (v === "" ? null : v));
const money = (max: number) => z.coerce.number().int("Use whole cents.").min(0, "Use 0 or more.").max(max, "That amount is too large.");
const whole = (min: number, max: number) => z.coerce.number().int("Use a whole number.").min(min, `Use ${min} or more.`).max(max, `Use at most ${max}.`);
const text = (max: number) => z.string().trim().min(1, "Required.").max(max, `Use at most ${max} characters.`);

export const SocialLinks = z.strictObject({
  instagram: optionalHttpsUrl,
  facebook: optionalHttpsUrl,
  tiktok: optionalHttpsUrl,
  youtube: optionalHttpsUrl,
});

export const BankDetails = z.strictObject({
  bank: text(80),
  branch: text(80),
  accountName: text(80),
  accountNumber: z.string().trim().regex(/^[0-9 -]{4,40}$/, "Use digits, spaces or dashes (4–40)."),
});

/** Courier name → tracking page, with `{tracking}` where the number goes. */
export const TrackingTemplate = z
  .string()
  .trim()
  .max(300, "Use at most 300 characters.")
  .regex(/^https:\/\/[^\s"'<>]*\{tracking\}[^\s"'<>]*$/, "Use an https:// link containing {tracking}.");

/** Every editable key, with the rule for its value. Keys are the `settings` table's keys. */
export const SETTING_SCHEMAS = {
  // Store
  shop_name: text(60),
  support_email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254)),
  whatsapp_number: PhoneInput,
  google_review_url: optionalHttpsUrl,
  social_links: SocialLinks,
  // Checkout
  bank_transfer_enabled: z.boolean(),
  bank_transfer_details: BankDetails,
  delivery_fee_cents: money(10_000_00),
  free_delivery_threshold_cents: money(10_000_000_00),
  unpaid_expiry_hours_card: whole(1, 72),
  unpaid_expiry_hours_bank: whole(12, 168),
  // Studio
  free_revisions: whole(0, 20),
  /** Photos and proofs are deleted this long after shipping: never longer than the privacy notice says. */
  retention_days_photos: whole(7, ORDER_PHOTO_DAYS),
  couriers: z.array(text(60)).min(1, "Keep at least one courier.").max(30, "Use at most 30 couriers."),
  courier_tracking_urls: z.record(text(60), TrackingTemplate),
  // Notifications
  quiet_hours_enabled: z.boolean(),
  // Security
  /** Off: the CSP is sent as Report-Only (prompt 15, SEC-3.1). On: the browser enforces it. No deploy needed. */
  csp_enforce: z.boolean(),
} as const;

export type SettingKey = keyof typeof SETTING_SCHEMAS;
export const SETTING_KEYS = Object.keys(SETTING_SCHEMAS) as SettingKey[];
export type SettingValue<K extends SettingKey> = z.output<(typeof SETTING_SCHEMAS)[K]>;

/** Which section of the page each key belongs to. */
export const SECTION_KEYS: Readonly<Record<SettingsSection, readonly SettingKey[]>> = {
  store: ["shop_name", "support_email", "whatsapp_number", "google_review_url", "social_links"],
  checkout: [
    "bank_transfer_enabled", "bank_transfer_details", "delivery_fee_cents", "free_delivery_threshold_cents",
    "unpaid_expiry_hours_card", "unpaid_expiry_hours_bank",
  ],
  studio: ["free_revisions", "retention_days_photos", "couriers", "courier_tracking_urls"],
  notifications: ["quiet_hours_enabled"],
  security: ["csp_enforce"],
};

export const UpdateSettingInput = z.strictObject({ key: z.enum(SETTING_KEYS as [SettingKey, ...SettingKey[]]), value: z.unknown() });
export type UpdateSettingInput = z.input<typeof UpdateSettingInput>;

export const UpdateSettingsSectionInput = z.strictObject({
  section: z.enum(SETTINGS_SECTIONS),
  /** Some or all of the section's keys; each is checked with its own schema. */
  values: z.record(z.string().max(60), z.unknown()),
});
export type UpdateSettingsSectionInput = z.input<typeof UpdateSettingsSectionInput>;

export type SettingsValues = { readonly [K in SettingKey]: SettingValue<K> };

/** The settings page. `bank_transfer_details.accountNumber` is masked except in the owner's edit view. */
export interface SettingsViewDto {
  readonly sections: readonly SettingsSection[];
  readonly values: Partial<SettingsValues>;
  /** True when the bank account number is shown in full (the owner's edit form only). */
  readonly unmasked: boolean;
  /** Read-only facts shown alongside the forms. */
  readonly info: {
    readonly alertEmailConfigured: boolean;
    readonly productionChecklist: readonly string[];
  };
}

export interface SettingsSaveResultDto {
  /** Keys whose value actually changed (and were audited). */
  readonly changed: readonly SettingKey[];
}
