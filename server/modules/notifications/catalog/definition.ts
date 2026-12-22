import "server-only";
import type { z } from "zod";
import type { DbOrTx } from "@/server/db/client";
import { AppError } from "@/server/lib/errors";
import type { SecretBox } from "@/server/lib/secret-box";
import type { NotificationConfig, NotificationCustomers, NotificationNewsletter, NotificationOrders, NotificationProofs, NotificationStaff } from "../ports";
import type { RenderedEmail } from "../templates/email";

// One `MessageDefinition` per outbox type (open/closed: a new message is a new definition, not a
// new branch in the processor).

/** Who a message is for. Quiet hours apply to customer messages only. */
export type Audience = "customer" | "staff" | "alert" | "admin_user";

/** What a definition may use to load and address a message. */
export interface MessageEnv {
  readonly db: DbOrTx;
  readonly appUrl: string;
  /** ADMIN_ALERT_EMAIL; null when not configured (development). */
  readonly alertEmail: string | null;
  readonly config: NotificationConfig;
  readonly orders: NotificationOrders;
  readonly customers: NotificationCustomers;
  readonly staff: NotificationStaff;
  readonly proofs: NotificationProofs;
  readonly newsletter: NotificationNewsletter;
  readonly secretBox: SecretBox;
}

export type RecipientEnv = Pick<MessageEnv, "alertEmail" | "config">;

export interface MessageDefinition<P, V> {
  readonly type: string;
  readonly audience: Audience;
  /** The payload as enqueued. Ids and references; the view is loaded fresh at send time. */
  readonly payload: z.ZodType<P>;
  /** Customer message sent even in quiet hours (payments, order received, account security). */
  readonly urgent?: boolean;
  /** Payload fields holding secrets (encrypted tokens, an old email): replaced once sent. */
  readonly redact?: readonly string[];
  /** The data the email needs, or null when there is nothing to send (e.g. the order is gone). */
  load(payload: P, env: MessageEnv): Promise<V | null>;
  /** Recipient resolver. */
  recipients(view: NoInfer<V>, env: RecipientEnv): readonly string[];
  render(view: NoInfer<V>, env: { readonly appUrl: string }): RenderedEmail;
  /** Differently worded copies for other people (e.g. the studio's "paid" notice). */
  copies?(view: NoInfer<V>, env: MessageEnv): readonly Delivery[];
}

export interface Delivery {
  readonly to: readonly string[];
  readonly email: RenderedEmail;
  readonly replyTo: string;
}

/** The type-erased entry the processor works with. */
export interface CatalogEntry {
  readonly type: string;
  readonly audience: Audience;
  readonly urgent: boolean;
  readonly redact: readonly string[];
  /** Parses the payload, loads, addresses and renders. Empty: nothing to send. */
  prepare(raw: unknown, env: MessageEnv): Promise<readonly Delivery[]>;
  /** True when the payload matches the schema (catalogue tests). */
  accepts(raw: unknown): boolean;
}

/** A message that can never be delivered (bad payload, unknown type): no retries. */
export class PermanentDeliveryError extends AppError {
  readonly code = "INTERNAL";
  readonly status = 500;
}

export const REDACTED = "[redacted]";

export function defineMessage<P, V>(definition: MessageDefinition<P, V>): CatalogEntry & { readonly definition: MessageDefinition<P, V> } {
  return {
    definition,
    type: definition.type,
    audience: definition.audience,
    urgent: definition.urgent ?? false,
    redact: definition.redact ?? [],
    accepts: (raw) => definition.payload.safeParse(raw).success,
    async prepare(raw, env) {
      const parsed = definition.payload.safeParse(raw);
      if (!parsed.success) throw new PermanentDeliveryError(`Invalid payload for ${definition.type}`);
      const view = await definition.load(parsed.data, env);
      if (view === null) return [];
      const to = definition.recipients(view, env).filter((address) => address.length > 0);
      const main: Delivery[] = to.length === 0 ? [] : [{ to, email: definition.render(view, env), replyTo: env.config.supportEmail }];
      return [...main, ...(definition.copies?.(view, env) ?? []).filter((copy) => copy.to.length > 0)];
    },
  };
}
