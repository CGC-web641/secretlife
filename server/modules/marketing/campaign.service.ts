import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { EmailAdapter } from "@/server/adapters/email/types";
import { enforceRateLimit, type RateLimiter, type RateLimitRule } from "@/server/adapters/rate-limit/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import type { BulkOutbox } from "@/server/lib/outbox/outbox";
import { parseInput } from "@/server/lib/validation";
import { CampaignContent, SendCampaignInput, StopCampaignInput, type CampaignDto, type MarketingOverviewDto } from "@/shared/schemas/marketing";
import { campaignEmail } from "./campaign-email";
import type { Recipient } from "./newsletter-links";
import type {
  CampaignRecord, CampaignRepository, MarketingCustomers, MarketingGuard, MarketingImages, MarketingSettings, MarketingStaff, SubscriberRepository,
} from "./ports";

/** Outbox rows sent by the `campaign-emails` job: one per recipient, ids only. */
export const CAMPAIGN_MESSAGE = "newsletter.campaign_email";
export const CAMPAIGNS_SHOWN = 20;
export const TEST_LIMIT: RateLimitRule = { limit: 10, windowSeconds: 60 * 60 };

export interface CampaignDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly outbox: BulkOutbox;
  readonly email: EmailAdapter;
  readonly appUrl: string;
  readonly guard: MarketingGuard;
  readonly staff: MarketingStaff;
  readonly settings: MarketingSettings;
  readonly images: MarketingImages;
  readonly subscribers: SubscriberRepository;
  readonly customers: MarketingCustomers;
  readonly campaigns: CampaignRepository;
}

const toDto = (c: CampaignRecord): CampaignDto => ({
  id: c.id, kind: c.kind, subject: c.subject, recipients: c.recipients, sent: c.sent, createdAt: c.createdAt.toISOString(), stopped: c.stoppedAt !== null,
});

/** The owner's special-offer and new-arrival emails (Admin → Emails). */
export class CampaignService {
  constructor(private readonly d: CampaignDeps) {}

  /** Audience size, daily limit and the newest campaigns. Owner only. @throws UnauthorizedError, ForbiddenError. */
  async overview(rc: RequestContext): Promise<MarketingOverviewDto> {
    await this.d.guard.requireRole(rc, "owner");
    const [audience, { dailyLimit }, campaigns] = await Promise.all([
      this.audience(), this.d.settings.campaignLimits(this.d.db), this.d.campaigns.newest(this.d.db, CAMPAIGNS_SHOWN),
    ]);
    return { audience: audience.length, subscribers: audience.filter((r) => r.kind === "subscriber").length, dailyLimit, campaigns: campaigns.map(toDto) };
  }

  /** Emails one copy to the signed-in owner. @throws UnauthorizedError, ForbiddenError, ValidationError, RateLimitedError. */
  async sendTest(rc: RequestContext, raw: unknown): Promise<void> {
    const { id } = await this.d.guard.requireRole(rc, "owner");
    const content = parseInput(CampaignContent, raw);
    await enforceRateLimit(this.d.rateLimiter, `campaign-test:${id}`, TEST_LIMIT);
    const imageUrl = await this.imageUrl(content);
    const [me, { supportEmail }] = await Promise.all([this.d.staff.contact(this.d.db, id), this.d.settings.campaignLimits(this.d.db)]);
    if (!me) throw new NotFoundError();
    // The test copy's unsubscribe link opens the page but belongs to nobody.
    const email = campaignEmail(content, { appUrl: this.d.appUrl, imageUrl, unsubscribeUrl: `${this.d.appUrl}/newsletter/unsubscribe/test` });
    await this.d.email.send({ to: me.email, ...email, replyTo: supportEmail });
  }

  /**
   * Queues the campaign for everyone on the list, each address once; the job sends it at the pace of
   * the daily limit. The same form sent twice queues once. Owner only; audited.
   * @throws UnauthorizedError, ForbiddenError, ValidationError, ConflictError (nobody to send to).
   */
  async send(rc: RequestContext, raw: unknown): Promise<CampaignDto> {
    const { id: by } = await this.d.guard.requireRole(rc, "owner");
    const { id, content } = parseInput(SendCampaignInput, raw);
    await this.imageUrl(content);
    const audience = await this.audience();
    if (audience.length === 0) throw new ConflictError("Nobody has subscribed yet, so there is no one to send this to.");
    await this.d.tx.run(async (tx) => {
      if (!(await this.d.campaigns.insert(tx, { ...content, id, recipients: audience.length, by, now: this.d.clock.now() }))) return;
      await this.d.outbox.enqueueMany(tx, audience.map(({ kind, id: recipientId }) => ({
        type: CAMPAIGN_MESSAGE, payload: { campaignId: id, kind, recipientId }, dedupeKey: `campaign:${id}:${recipientId}`,
      })));
      await this.d.audit.record(tx, rc, { action: "campaign.queued", entityType: "email_campaign", entityId: id, details: { kind: content.kind, recipients: audience.length } });
    });
    return this.get(id);
  }

  /** Stops a campaign: emails not sent yet are dropped. Owner only; audited. @throws …, ConflictError (already stopped). */
  async stop(rc: RequestContext, raw: unknown): Promise<CampaignDto> {
    await this.d.guard.requireRole(rc, "owner");
    const { id } = parseInput(StopCampaignInput, raw);
    await this.d.tx.run(async (tx) => {
      if (!(await this.d.campaigns.stop(tx, id, this.d.clock.now()))) throw new ConflictError("That email is already stopped.");
      await this.d.audit.record(tx, rc, { action: "campaign.stopped", entityType: "email_campaign", entityId: id });
    });
    return this.get(id);
  }

  /** Newsletter subscribers and customers who opted in, each address once. */
  private async audience(): Promise<readonly Recipient[]> {
    const [subscribers, customers] = await Promise.all([this.d.subscribers.active(this.d.db), this.d.customers.optedIn(this.d.db)]);
    const byEmail = new Map<string, Recipient>(customers.map(({ id, email }) => [email, { kind: "customer", id }]));
    for (const { id, email } of subscribers) byEmail.set(email, { kind: "subscriber", id });
    return [...byEmail.values()];
  }

  private async get(id: string): Promise<CampaignDto> {
    const campaign = await this.d.campaigns.find(this.d.db, id);
    if (!campaign) throw new NotFoundError();
    return toDto(campaign);
  }

  private async imageUrl({ imageUploadId }: CampaignContent): Promise<string | null> {
    if (!imageUploadId) return null;
    const url = await this.d.images.catalogImageUrl(imageUploadId);
    if (!url) throw new ValidationError(undefined, { imageUploadId: ["Choose an image from the library."] });
    return url;
  }
}
