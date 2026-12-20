import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import { enforceRateLimit, type RateLimiter, type RateLimitRule } from "@/server/adapters/rate-limit/types";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { sha256Hex } from "@/server/lib/crypto";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { DAY_MS } from "@/server/lib/time";
import { parseInput } from "@/server/lib/validation";
import { CURRENT_NEWSLETTER_CONSENT } from "@/shared/legal/terms-versions";
import { SubscribeInput } from "@/shared/schemas/marketing";
import type { NewsletterLinks, Recipient } from "./newsletter-links";
import type { MarketingCustomers, SubscriberRecord, SubscriberRepository } from "./ports";

const HOUR_SECONDS = 60 * 60;
/** A confirmation link works this long; a request not confirmed by then is deleted. */
export const CONFIRM_TTL_MS = 7 * DAY_MS;
export const SUBSCRIBE_LIMITS = {
  ip: { limit: 10, windowSeconds: HOUR_SECONDS },
  email: { limit: 3, windowSeconds: 24 * HOUR_SECONDS },
  /** Whole shop. Low, because confirmation emails share Resend's daily quota with order emails and sign-in codes. */
  all: { limit: 30, windowSeconds: 24 * HOUR_SECONDS },
} as const satisfies Record<string, RateLimitRule>;

export interface NewsletterDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly subscribers: SubscriberRepository;
  readonly customers: MarketingCustomers;
  readonly links: NewsletterLinks;
}

const isActive = (s: SubscriberRecord): boolean => s.confirmedAt !== null && s.unsubscribedAt === null;

/**
 * The footer's newsletter sign-up (ADR 0030). Double opt-in: an address gets nothing but one
 * confirmation email until its owner confirms, so nobody can sign up someone else.
 */
export class NewsletterService {
  constructor(private readonly d: NewsletterDeps) {}

  /**
   * Public. Records the request and queues the confirmation email. The answer is the same for new,
   * waiting and existing subscribers, so it never tells who is on the list.
   * @throws ValidationError, RateLimitedError.
   */
  async subscribe(rc: RequestContext, raw: unknown): Promise<void> {
    const { email, website } = parseInput(SubscribeInput, raw);
    if (website) return; // A bot filled in the hidden field: answer as if it worked.
    await this.limit(rc, email);
    const existing = await this.d.subscribers.findByEmail(this.d.db, email);
    if (existing && isActive(existing)) return;
    const { version, text } = CURRENT_NEWSLETTER_CONSENT;
    await this.d.tx.run(async (tx) => {
      const id = await this.d.subscribers.request(tx, { id: this.d.random.uuid(), email, version, wording: text, now: this.d.clock.now() });
      await this.d.outbox.enqueue(tx, { type: "newsletter.confirm", payload: { subscriberId: id } });
    });
  }

  /** Public, by signed link. False when the link is wrong, out of date or replaced by a newer one. */
  async confirm(rc: RequestContext, token: string): Promise<boolean> {
    const link = await this.d.links.readConfirm(token);
    const subscriber = link ? await this.d.subscribers.findById(this.d.db, link.id) : null;
    if (!link || subscriber?.requestedAt.getTime() !== link.requestedAt) return false;
    if (isActive(subscriber)) return true;
    const now = this.d.clock.now();
    // A link that was used already can't undo a later unsubscribe.
    const used = subscriber.confirmedAt !== null && subscriber.confirmedAt >= subscriber.requestedAt;
    if (used || now.getTime() - link.requestedAt > CONFIRM_TTL_MS) return false;
    await this.d.tx.run(async (tx) => {
      await this.d.subscribers.confirm(tx, subscriber.id, now);
      await this.d.audit.record(tx, rc, { action: "newsletter.confirmed", entityType: "newsletter_subscriber", entityId: subscriber.id, details: { version: subscriber.consentVersion } });
    });
    return true;
  }

  /**
   * Public, by signed link; never expires. Stops every marketing email to the address: the
   * newsletter and the account's opt-in. Doing it twice is fine. False only for a wrong link.
   */
  async unsubscribe(rc: RequestContext, token: string): Promise<boolean> {
    const recipient = await this.d.links.readUnsubscribe(token);
    if (!recipient) return false;
    const email = await this.addressOf(recipient);
    if (email === null) return true; // Deleted since: nothing is sent any more.
    await this.d.tx.run(async (tx) => {
      const stopped = await this.d.subscribers.unsubscribe(tx, email, this.d.clock.now());
      if (stopped) await this.d.audit.record(tx, rc, { action: "newsletter.unsubscribed", entityType: `newsletter_${recipient.kind}`, entityId: recipient.id });
      await this.d.customers.withdraw(tx, rc, email);
    });
    return true;
  }

  /** The confirmation email's address and link, or null when there is nothing left to confirm. */
  async confirmation(db: DbOrTx, subscriberId: string): Promise<{ readonly email: string; readonly confirmUrl: string } | null> {
    const s = await this.d.subscribers.findById(db, subscriberId);
    return s && !isActive(s) ? { email: s.email, confirmUrl: await this.d.links.confirmUrl(s.id, s.requestedAt) } : null;
  }

  /** The customer turned marketing emails off on their account: the newsletter stops too. */
  async stopFor(tx: Tx, email: string): Promise<void> {
    await this.d.subscribers.unsubscribe(tx, email, this.d.clock.now());
  }

  /** Account erasure: the address is removed from the list. */
  async forget(tx: Tx, email: string): Promise<void> {
    await this.d.subscribers.remove(tx, email);
  }

  /** What is held for an address, for the customer's data export. */
  async exportFor(db: DbOrTx, email: string): Promise<Record<string, unknown> | null> {
    const s = await this.d.subscribers.findByEmail(db, email);
    return s && {
      version: s.consentVersion, wording: s.consentWording, requestedAt: s.requestedAt.toISOString(),
      confirmedAt: s.confirmedAt?.toISOString() ?? null, unsubscribedAt: s.unsubscribedAt?.toISOString() ?? null,
    };
  }

  /** Deletes sign-ups not confirmed within 7 days. System work (retention job). */
  async purgeUnconfirmed(limit: number): Promise<number> {
    return this.d.subscribers.deleteUnconfirmed(this.d.db, new Date(this.d.clock.now().getTime() - CONFIRM_TTL_MS), limit);
  }

  private async addressOf({ kind, id }: Recipient): Promise<string | null> {
    if (kind === "customer") return this.d.customers.email(this.d.db, id);
    return (await this.d.subscribers.findById(this.d.db, id))?.email ?? null;
  }

  private async limit(rc: RequestContext, email: string): Promise<void> {
    if (rc.ip) await enforceRateLimit(this.d.rateLimiter, `newsletter-ip:${rc.ip}`, SUBSCRIBE_LIMITS.ip);
    await enforceRateLimit(this.d.rateLimiter, `newsletter-email:${await sha256Hex(email)}`, SUBSCRIBE_LIMITS.email);
    await enforceRateLimit(this.d.rateLimiter, "newsletter-all", SUBSCRIBE_LIMITS.all);
  }
}
