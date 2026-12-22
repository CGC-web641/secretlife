import { z } from "zod";
import { ORDER_PHOTO_DAYS } from "@/shared/retention";
import { PhoneInput } from "./checkout";
import { CAMPAIGN_KINDS } from "./marketing";

// The owner's Settings area (prompt 13): one Zod schema per settings key. Client-safe, so the
// forms validate with the same rules the server enforces.

export const SETTINGS_SECTIONS = ["store", "home", "checkout", "studio", "notifications", "security"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const HTTPS = /^https:\/\/[^\s"'<>]+$/;
/** "www.facebook.com/shop", as people copy it: a domain with no scheme. */
const BARE_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i;
/**
 * An https link, or "" for none (stored as null). A link typed without `https://` gets it. Null is
 * accepted too: stored values are read back through this same schema.
 */
const optionalHttpsUrl = z
  .string()
  .trim()
  .transform((v) => (BARE_DOMAIN.test(v) ? `https://${v}` : v))
  .pipe(z.string()
    .max(300, "Use at most 300 characters.")
    .refine((v) => v === "" || HTTPS.test(v), "Use an https:// link, or leave it empty."))
  .transform((v) => (v === "" ? null : v))
  .nullable();
const money = (max: number) => z.coerce.number().int("Use whole cents.").min(0, "Use 0 or more.").max(max, "That amount is too large.");
const whole = (min: number, max: number) => z.coerce.number().int("Use a whole number.").min(min, `Use ${min} or more.`).max(max, `Use at most ${max}.`);
const text = (max: number) => z.string().trim().min(1, "Required.").max(max, `Use at most ${max} characters.`);

export const SocialLinks = z.strictObject({
  instagram: optionalHttpsUrl,
  facebook: optionalHttpsUrl,
  tiktok: optionalHttpsUrl,
  youtube: optionalHttpsUrl,
});

/** The home page's offers panel. It shows only while a product is discounted. */
export const SpecialOffer = z.strictObject({
  eyebrow: z.string().trim().max(40, "Use at most 40 characters for the small heading."),
  title: z.string().trim().min(1, "Enter a title.").max(60, "Use at most 60 characters for the title."),
  /** "" for the automatic line, which states the biggest discount running now. */
  text: z.string().trim().max(200, "Use at most 200 characters for the text."),
  /** A catalogue image; null for the photo of the product with the biggest discount. */
  imageUploadId: z.uuid("Choose an image from the library.").nullable(),
});

export const MAX_HERO_BANNERS = 8;
/** The big pictures at the top of the home page, in the order they are shown. None: the built-in banner. */
export const HeroBanners = z
  .array(z.strictObject({
    /** Catalogue images. Phones get their own upright picture, or the wide one cropped when it is null. */
    imageUploadId: z.uuid("Choose an image from the library."),
    phoneImageUploadId: z.uuid("Choose an image from the library.").nullable(),
    alt: z.string().trim().min(1, "Describe every banner, including any words in the picture.").max(200, "Use at most 200 characters for each description."),
  }))
  .max(MAX_HERO_BANNERS, `Use at most ${MAX_HERO_BANNERS} banners.`);

/** The home page's pop-up for new arrivals or special offers. */
export const PromoPopup = z
  .strictObject({
    enabled: z.boolean(),
    /** What it announces, and so where its button leads. */
    kind: z.enum(CAMPAIGN_KINDS),
    /** The owner's own picture; null shows the new or discounted products themselves. */
    imageUploadId: z.uuid("Choose an image from the library.").nullable(),
    alt: z.string().trim().max(200, "Use at most 200 characters for the description."),
    buttonLabel: z.string().trim().min(1, "Enter the button's words.").max(30, "Use at most 30 characters for the button."),
    /** The small line under the button; "" for none. */
    note: z.string().trim().max(40, "Use at most 40 characters for the small line."),
  })
  .refine((p) => !p.enabled || p.imageUploadId === null || p.alt !== "", "Describe the picture, including any words in it.");

export const MAX_CUSTOMER_REVIEWS = 12;
/** What customers said, in the order the home page shows them. */
export const CustomerReviews = z
  .array(z.strictObject({
    quote: z.string().trim().min(1, "Enter what the customer said.").max(400, "Use at most 400 characters for each comment."),
    name: z.string().trim().min(1, "Enter a name for every comment.").max(60, "Use at most 60 characters for each name."),
  }))
  .max(MAX_CUSTOMER_REVIEWS, `Use at most ${MAX_CUSTOMER_REVIEWS} comments.`);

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
  // Home page
  hero_banners: HeroBanners,
  promo_popup: PromoPopup,
  special_offer: SpecialOffer,
  customer_reviews: CustomerReviews,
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
  /** Campaign emails per 24 hours, so they can't use up the provider's quota for codes and order emails. */
  campaign_daily_limit: whole(1, 50_000),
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
  home: ["hero_banners", "promo_popup", "special_offer", "customer_reviews"],
  checkout: [
    "bank_transfer_enabled", "bank_transfer_details", "delivery_fee_cents", "free_delivery_threshold_cents",
    "unpaid_expiry_hours_card", "unpaid_expiry_hours_bank",
  ],
  studio: ["free_revisions", "retention_days_photos", "couriers", "courier_tracking_urls"],
  notifications: ["quiet_hours_enabled", "campaign_daily_limit"],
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

export type SocialNetwork = keyof z.output<typeof SocialLinks>;
/** One of the shop's profiles; only the ones the owner has set exist. */
export interface SocialProfile {
  readonly network: SocialNetwork;
  readonly url: string;
}

export type HeroBannerSetting = z.output<typeof HeroBanners>[number];
export type CustomerReview = z.output<typeof CustomerReviews>[number];

export type PromoPopupSetting = z.output<typeof PromoPopup>;
export interface PromoPopupDto extends Pick<PromoPopupSetting, "kind" | "buttonLabel" | "note"> {
  /** The owner's own picture; null to show the products. */
  readonly picture: { readonly id: string; readonly url: string; readonly alt: string } | null;
}

/** The owner's home page content, ready to render. */
export interface HomeContentDto {
  /** Empty: the page shows its built-in banner. `phoneUrl` null: the wide picture, cropped. */
  readonly banners: readonly { readonly url: string; readonly phoneUrl: string | null; readonly alt: string }[];
  /** Null while it is off. */
  readonly popup: PromoPopupDto | null;
  readonly offer: { readonly eyebrow: string; readonly title: string; readonly text: string; readonly imageUrl: string | null };
  readonly reviews: readonly CustomerReview[];
}
