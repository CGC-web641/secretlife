import "server-only";
import { CUSTOMER_MESSAGES } from "./customer-messages";
import type { CatalogEntry } from "./definition";
import { OTHER_MESSAGES } from "./other-messages";

export { type Audience, type CatalogEntry, type Delivery, type MessageDefinition, type MessageEnv, PermanentDeliveryError, REDACTED } from "./definition";
export * from "./customer-messages";
export * from "./other-messages";

/**
 * Outbox types handled by scheduled jobs (prompt 12), not by email. The processor leaves them alone.
 * - `payment.retrieval_check`: re-checks a card payment with PayHere's retrieval API.
 * - `customer.deleted`: schedules the deleted customer's photo clean-up.
 * - `newsletter.campaign_email`: one copy of the owner's campaign (marketing module, at its own pace).
 */
export const JOB_MESSAGE_TYPES: readonly string[] = ["payment.retrieval_check", "customer.deleted", "newsletter.campaign_email"];

/** Every message the processor delivers, by type. */
export class MessageCatalog {
  private readonly byType: ReadonlyMap<string, CatalogEntry>;

  constructor(entries: readonly CatalogEntry[]) {
    this.byType = new Map(entries.map((entry) => [entry.type, entry]));
    if (this.byType.size !== entries.length) throw new Error("Duplicate message type in the catalogue");
  }

  get(type: string): CatalogEntry | undefined {
    return this.byType.get(type);
  }

  types(): readonly string[] {
    return [...this.byType.keys()];
  }
}

export const MESSAGE_CATALOG = new MessageCatalog([...CUSTOMER_MESSAGES, ...OTHER_MESSAGES]);
