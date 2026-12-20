import "server-only";
import { z } from "zod";
import type { DbOrTx } from "@/server/db/client";
import type { CampaignLimits, MarketingSettings } from "@/server/modules/marketing";
import type { NotificationConfig, NotificationSettingsSource } from "@/server/modules/notifications";
import type { NotificationSettingsDto } from "@/shared/schemas/notifications";
import type { CheckoutSettingsReader } from "./checkout-settings";
import type { ProofSettingsReader } from "./order-settings";
import type { StoreSettingsRepository } from "./ports";

/**
 * Placeholders until the owner sets them in Admin → Settings.
 * TODO(client): the shop's support inbox and WhatsApp business number.
 */
export const NOTIFICATION_DEFAULTS = { supportEmail: "hello@secretlife.lk", whatsappNumber: "+94770000000", googleReviewUrl: null, quietHoursEnabled: true } as const;
/** Campaign emails per 24 hours: half of Resend's free 100 a day. TODO(client): raise it to fit the plan. */
export const CAMPAIGN_DAILY_LIMIT_DEFAULT = 50;

const KEYS = { supportEmail: "support_email", whatsappNumber: "whatsapp_number", googleReviewUrl: "google_review_url", quietHoursEnabled: "quiet_hours_enabled", freeRevisions: "free_revisions" } as const;

const REVIEWS_OFF = "";
const Email = z.email().max(254);
const Phone = z.string().regex(/^\+94\d{9}$/);
const ReviewUrl = z.string().max(300).regex(/^https:\/\/[^\s"'<>]+$/);

const pick = <T>(schema: z.ZodType<T>, value: unknown, fallback: T): T => {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
};

/** Reads the owner's message settings; a missing or malformed value falls back to its default. */
export class NotificationSettingsReader implements NotificationSettingsSource, MarketingSettings {
  constructor(private readonly d: { readonly settings: StoreSettingsRepository; readonly checkout: CheckoutSettingsReader; readonly proofs: ProofSettingsReader }) {}

  async settingsDto(db: DbOrTx): Promise<NotificationSettingsDto> {
    const [email, phone, review, quiet, freeRevisions] = await Promise.all([
      ...[KEYS.supportEmail, KEYS.whatsappNumber, KEYS.googleReviewUrl, KEYS.quietHoursEnabled].map((key) => this.d.settings.getJson(db, key)),
      this.d.proofs.freeRevisions(db),
    ]);
    return {
      supportEmail: pick(Email, email, NOTIFICATION_DEFAULTS.supportEmail),
      whatsappNumber: pick(Phone, phone, NOTIFICATION_DEFAULTS.whatsappNumber),
      googleReviewUrl: review === REVIEWS_OFF ? null : pick(ReviewUrl.nullable(), review, NOTIFICATION_DEFAULTS.googleReviewUrl),
      quietHoursEnabled: pick(z.boolean(), quiet, NOTIFICATION_DEFAULTS.quietHoursEnabled),
      freeRevisions: Number(freeRevisions),
    };
  }

  /** Whether the owner has set a Google review link (review requests are sent only then; prompt 12). */
  async reviewLinkConfigured(db: DbOrTx): Promise<boolean> {
    return (await this.settingsDto(db)).googleReviewUrl !== null;
  }

  /** What the campaign job needs: its daily limit, quiet hours and the reply address. */
  async campaignLimits(db: DbOrTx): Promise<CampaignLimits> {
    const [{ supportEmail, quietHoursEnabled }, limit] = await Promise.all([this.settingsDto(db), this.d.settings.getJson(db, "campaign_daily_limit")]);
    return { supportEmail, quietHoursEnabled, dailyLimit: pick(z.number().int().positive(), limit, CAMPAIGN_DAILY_LIMIT_DEFAULT) };
  }

  async config(db: DbOrTx): Promise<NotificationConfig> {
    const [dto, checkout] = await Promise.all([this.settingsDto(db), this.d.checkout.checkoutSettings(db)]);
    return { supportEmail: dto.supportEmail, whatsappNumber: dto.whatsappNumber, googleReviewUrl: dto.googleReviewUrl, quietHoursEnabled: dto.quietHoursEnabled, bankDetails: checkout.bankDetails };
  }
}
