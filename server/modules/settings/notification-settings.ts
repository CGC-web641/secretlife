import "server-only";
import { z } from "zod";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { parseInput } from "@/server/lib/validation";
import type { NotificationConfig, NotificationSettingsSource } from "@/server/modules/notifications";
import { NotificationSettingsInput, type NotificationSettingsDto } from "@/shared/schemas/notifications";
import type { CheckoutSettingsReader } from "./checkout-settings";
import type { ProofSettingsReader } from "./order-settings";
import type { StoreSettingsRepository } from "./ports";
import type { StaffGuard } from "./store-options.service";

/**
 * Placeholders until the owner sets them on the notification settings page.
 * TODO(client): the shop's support inbox and WhatsApp business number.
 */
export const NOTIFICATION_DEFAULTS = { supportEmail: "hello@secretlife.lk", whatsappNumber: "+94770000000", googleReviewUrl: null, quietHoursEnabled: true } as const;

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
export class NotificationSettingsReader implements NotificationSettingsSource {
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

  async config(db: DbOrTx): Promise<NotificationConfig> {
    const [dto, checkout] = await Promise.all([this.settingsDto(db), this.d.checkout.checkoutSettings(db)]);
    return { supportEmail: dto.supportEmail, whatsappNumber: dto.whatsappNumber, googleReviewUrl: dto.googleReviewUrl, quietHoursEnabled: dto.quietHoursEnabled, bankDetails: checkout.bankDetails };
  }
}

export interface NotificationSettingsServiceDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly guard: StaffGuard;
  readonly settings: StoreSettingsRepository;
  readonly reader: NotificationSettingsReader;
}

/** The owner's notification settings page (prompt 11). */
export class NotificationSettingsService {
  constructor(private readonly d: NotificationSettingsServiceDeps) {}

  /** Owner only. @throws UnauthorizedError, ForbiddenError. */
  async get(rc: RequestContext): Promise<NotificationSettingsDto> {
    await this.d.guard.requireRole(rc, "owner");
    return this.d.reader.settingsDto(this.d.db);
  }

  /** Saves all five settings at once; audited with the keys, not the values. Owner only. @throws UnauthorizedError, ForbiddenError, ValidationError. */
  async update(rc: RequestContext, raw: unknown): Promise<NotificationSettingsDto> {
    await this.d.guard.requireRole(rc, "owner");
    const input = parseInput(NotificationSettingsInput, raw);
    const now = this.d.clock.now();
    const by = rc.actor.type === "admin" ? rc.actor.id : null;
    await this.d.tx.run(async (tx) => {
      // settings.value is NOT NULL: a cleared review link is stored as "" (off), read back as null.
      const values = { ...input, googleReviewUrl: input.googleReviewUrl ?? REVIEWS_OFF };
      for (const field of Object.keys(KEYS) as (keyof typeof KEYS)[]) await this.d.settings.setJson(tx, KEYS[field], values[field], { now, by });
      await this.d.audit.record(tx, rc, { action: "settings.notifications_updated", entityType: "settings", entityId: "notifications", details: { keys: Object.values(KEYS) } });
    });
    return this.d.reader.settingsDto(this.d.db);
  }
}
