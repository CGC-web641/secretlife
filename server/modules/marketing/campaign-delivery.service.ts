import "server-only";
import { z } from "zod";
import type { Clock } from "@/server/adapters/clock";
import type { EmailAdapter } from "@/server/adapters/email/types";
import type { DbOrTx } from "@/server/db/client";
import { DAY_MS } from "@/server/lib/time";
import { quietHoursEnd } from "@/server/modules/notifications";
import { campaignEmail } from "./campaign-email";
import { CAMPAIGN_MESSAGE } from "./campaign.service";
import type { NewsletterLinks, Recipient } from "./newsletter-links";
import type { CampaignQueue, CampaignRepository, MarketingCustomers, MarketingImages, MarketingSettings, SubscriberRepository } from "./ports";

/** Emails per run. The job runs every 5 minutes, after the order emails. */
export const CAMPAIGN_BATCH = 25;

const Payload = z.object({ campaignId: z.uuid(), kind: z.enum(["subscriber", "customer"]), recipientId: z.uuid() });

export interface CampaignDeliveryDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly email: EmailAdapter;
  readonly appUrl: string;
  readonly settings: MarketingSettings;
  readonly images: MarketingImages;
  readonly subscribers: SubscriberRepository;
  readonly customers: MarketingCustomers;
  readonly campaigns: CampaignRepository;
  readonly links: NewsletterLinks;
  readonly queue: CampaignQueue;
}

export interface CampaignRunResult {
  readonly done: number;
  readonly retrying: number;
  readonly dead: number;
  /** True when quiet hours or the daily limit held everything back. */
  readonly held: boolean;
}

const HELD: CampaignRunResult = { done: 0, retrying: 0, dead: 0, held: true };

/**
 * Sends queued campaign emails, apart from the order emails so a big campaign never delays them.
 * Stays under the owner's daily limit, so campaigns can't use up the provider's quota that sign-in
 * codes and order emails need, and waits out quiet hours.
 */
export class CampaignDeliveryService {
  constructor(private readonly d: CampaignDeliveryDeps) {}

  /** System work, called by the job runner. */
  async sendDue(): Promise<CampaignRunResult> {
    const now = this.d.clock.now();
    const { dailyLimit, quietHoursEnabled, supportEmail } = await this.d.settings.campaignLimits(this.d.db);
    if (quietHoursEnabled && quietHoursEnd(now)) return HELD;
    const left = dailyLimit - (await this.d.queue.doneSince(CAMPAIGN_MESSAGE, new Date(now.getTime() - DAY_MS)));
    if (left <= 0) return HELD;
    const result = await this.d.queue.drain(CAMPAIGN_MESSAGE, (payload) => this.deliver(payload, supportEmail), { limit: Math.min(left, CAMPAIGN_BATCH), alertOnDead: false });
    return { ...result, held: false };
  }

  /** One email. Someone who unsubscribed since, or a stopped campaign, gets nothing. */
  private async deliver(raw: Readonly<Record<string, unknown>>, replyTo: string): Promise<void> {
    const { campaignId, kind, recipientId } = Payload.parse(raw);
    const recipient: Recipient = { kind, id: recipientId };
    const [campaign, to] = await Promise.all([this.d.campaigns.find(this.d.db, campaignId), this.address(recipient)]);
    if (!campaign || campaign.stoppedAt || !to) return;
    const imageUrl = campaign.imageUploadId ? await this.d.images.catalogImageUrl(campaign.imageUploadId) : null;
    const { page, oneClick } = await this.d.links.unsubscribeUrls(recipient);
    const email = campaignEmail(campaign, { appUrl: this.d.appUrl, imageUrl, unsubscribeUrl: page });
    await this.d.email.send({ to, ...email, replyTo, idempotencyKey: `campaign:${campaignId}:${recipientId}`, unsubscribeUrl: oneClick });
    await this.d.campaigns.countSent(this.d.db, campaignId);
  }

  private async address({ kind, id }: Recipient): Promise<string | null> {
    if (kind === "customer") return this.d.customers.optedInEmail(this.d.db, id);
    const s = await this.d.subscribers.findById(this.d.db, id);
    return s?.confirmedAt && !s.unsubscribedAt ? s.email : null;
  }
}
