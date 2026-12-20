import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { EmailAdapter } from "@/server/adapters/email/types";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import type { Hmac } from "@/server/lib/hmac";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { BulkOutbox, Outbox } from "@/server/lib/outbox/outbox";
import { CampaignDeliveryService } from "./campaign-delivery.service";
import { CampaignService } from "./campaign.service";
import { DrizzleCampaignRepository, DrizzleSubscriberRepository } from "./infra/drizzle-marketing.repositories";
import { NewsletterLinks } from "./newsletter-links";
import { NewsletterService } from "./newsletter.service";
import type { CampaignQueue, MarketingCustomers, MarketingGuard, MarketingImages, MarketingSettings, MarketingStaff } from "./ports";

// Public surface of the marketing module (ADR 0030): the newsletter list and the owner's campaigns.
export { CAMPAIGN_MESSAGE, CampaignService } from "./campaign.service";
export { CAMPAIGN_BATCH, CampaignDeliveryService, type CampaignRunResult } from "./campaign-delivery.service";
export { CONFIRM_TTL_MS, NewsletterService, SUBSCRIBE_LIMITS } from "./newsletter.service";
export type * from "./ports";

export interface MarketingServices {
  readonly newsletter: NewsletterService;
  /** Owner: write, test, send and stop campaigns. */
  readonly campaigns: CampaignService;
  /** The `campaign-emails` job. */
  readonly delivery: CampaignDeliveryService;
}

export interface MarketingModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly outbox: Outbox & BulkOutbox;
  readonly email: EmailAdapter;
  /** HMAC with AUTH_SECRET, for the links in emails. */
  readonly hmac: Hmac;
  readonly appUrl: string;
  /** From the auth module. */
  readonly guard: MarketingGuard;
  readonly staff: MarketingStaff;
  /** From the customers, settings, uploads and notifications modules. */
  readonly customers: MarketingCustomers;
  readonly settings: MarketingSettings;
  readonly images: MarketingImages;
  readonly queue: CampaignQueue;
}

/** Wiring for the composition root. Builds no connection and reads no key until a service is used. */
export function createMarketingModule(deps: MarketingModuleDeps): MarketingServices {
  const base = extendDeps(deps, { subscribers: new DrizzleSubscriberRepository(), campaigns: new DrizzleCampaignRepository(), links: new NewsletterLinks(deps) });
  return { newsletter: new NewsletterService(base), campaigns: new CampaignService(base), delivery: new CampaignDeliveryService(base) };
}
