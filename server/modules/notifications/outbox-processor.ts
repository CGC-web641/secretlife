import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { EmailAdapter } from "@/server/adapters/email/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import { AppError } from "@/server/lib/errors";
import type { Logger } from "@/server/lib/logger";
import type { Outbox } from "@/server/lib/outbox/outbox";
import type { SecretBox } from "@/server/lib/secret-box";
import { JOB_MESSAGE_TYPES, PermanentDeliveryError, REDACTED, type CatalogEntry, type MessageCatalog, type MessageEnv } from "./catalog";
import { afterFailure, PROCESSING_LEASE_MS, quietHoursEnd } from "./domain/schedule";
import type { NotificationCustomers, NotificationNewsletter, NotificationOrders, NotificationProofs, NotificationSettingsSource, NotificationStaff, OutboxRecord, OutboxStore } from "./ports";

export interface OutboxProcessorDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly log: Logger;
  readonly email: EmailAdapter;
  readonly outbox: Outbox;
  readonly secretBox: SecretBox;
  readonly appUrl: string;
  readonly alertEmail: string | null;
  readonly store: OutboxStore;
  readonly catalog: MessageCatalog;
  readonly orders: NotificationOrders;
  readonly customers: NotificationCustomers;
  readonly staff: NotificationStaff;
  readonly proofs: NotificationProofs;
  readonly newsletter: NotificationNewsletter;
  readonly settings: NotificationSettingsSource;
}

export type DeliveryOutcome = "sent" | "skipped" | "postponed" | "retrying" | "dead";
export type ProcessResult = Readonly<Record<DeliveryOutcome, number>>;

export const DEFAULT_BATCH = 25;
const ERROR_MAX = 200;

/** A failure reason safe to store and show: our own error messages, never a third party's text. */
function errorSummary(error: unknown): string {
  if (error instanceof AppError) return `${error.name}: ${error.message}`.slice(0, ERROR_MAX);
  return error instanceof Error ? error.name : "Error";
}

/** Alerts about alerts would loop: a dead alert or security message is only logged. */
const raisesDeadAlert = (type: string): boolean => !type.startsWith("alert.") && !type.startsWith("security.");

/**
 * Delivers outbox messages (prompt 11): claims due rows with `FOR UPDATE SKIP LOCKED` and a lease,
 * renders each through its catalogue definition and emails it, outside any transaction. Failures
 * back off 1 m, 5 m, 30 m, 2 h and 12 h; the 6th failure makes the row dead and alerts the owner
 * once. Customer messages wait for 07:00 Colombo during quiet hours unless they are urgent.
 * Secrets in the payload are replaced with "[redacted]" once the message is sent.
 */
export class OutboxProcessor {
  constructor(private readonly d: OutboxProcessorDeps) {}

  /** Processes up to `limit` due messages. System work: called by the job runner and after requests. */
  async process(options: { readonly limit?: number } = {}): Promise<ProcessResult> {
    const now = this.d.clock.now();
    const rows = await this.d.tx.run((tx) => this.d.store.claimDue(tx, { now, limit: options.limit ?? DEFAULT_BATCH, leaseUntil: new Date(now.getTime() + PROCESSING_LEASE_MS), skipTypes: JOB_MESSAGE_TYPES }));
    const result: Record<DeliveryOutcome, number> = { sent: 0, skipped: 0, postponed: 0, retrying: 0, dead: 0 };
    if (rows.length === 0) return result;
    const env = await this.env();
    for (const row of rows) result[await this.deliver(row, env)] += 1;
    return result;
  }

  private async env(): Promise<MessageEnv> {
    const { db, appUrl, alertEmail, orders, customers, staff, proofs, newsletter, secretBox } = this.d;
    return { db, appUrl, alertEmail, orders, customers, staff, proofs, newsletter, secretBox, config: await this.d.settings.config(db) };
  }

  private async deliver(row: OutboxRecord, env: MessageEnv): Promise<DeliveryOutcome> {
    const entry = this.d.catalog.get(row.type);
    try {
      if (!entry) throw new PermanentDeliveryError(`Unknown message type ${row.type}`);
      const quietUntil = this.quietUntil(entry, env);
      if (quietUntil) {
        await this.d.store.postpone(this.d.db, row.id, quietUntil);
        return "postponed";
      }
      const deliveries = await entry.prepare(row.payload, env);
      let n = 0;
      for (const delivery of deliveries) {
        for (const to of delivery.to) {
          n += 1;
          await this.d.email.send({ to, ...delivery.email, replyTo: delivery.replyTo, idempotencyKey: `outbox:${row.id}:${n}` });
        }
      }
      await this.d.store.markSent(this.d.db, row.id, { now: this.d.clock.now(), payload: redact(row.payload, entry.redact) });
      return n === 0 ? "skipped" : "sent";
    } catch (error) {
      return this.fail(row, error);
    }
  }

  private quietUntil(entry: CatalogEntry, env: MessageEnv): Date | null {
    if (entry.audience !== "customer" || entry.urgent || !env.config.quietHoursEnabled) return null;
    return quietHoursEnd(this.d.clock.now());
  }

  private async fail(row: OutboxRecord, error: unknown): Promise<DeliveryOutcome> {
    const now = this.d.clock.now();
    const attempts = row.attempts + 1;
    const outcome = error instanceof PermanentDeliveryError ? ({ status: "dead" } as const) : afterFailure(attempts, now);
    const lastError = errorSummary(error);
    this.d.log.warn("outbox.delivery_failed", { messageId: row.id, type: row.type, attempts, status: outcome.status, error: lastError });
    if (outcome.status === "pending") {
      await this.d.store.markFailed(this.d.db, row.id, { attempts, status: "pending", nextAttemptAt: outcome.nextAttemptAt, lastError });
      return "retrying";
    }
    await this.d.tx.run(async (tx) => {
      await this.d.store.markFailed(tx, row.id, { attempts, status: "dead", nextAttemptAt: now, lastError });
      // Deduped per message: a revived message that dies again doesn't alert twice.
      if (raisesDeadAlert(row.type)) await this.d.outbox.enqueue(tx, { type: "alert.outbox_dead", payload: { messageId: row.id, messageType: row.type }, dedupeKey: `alert.outbox_dead:${row.id}` });
    });
    return "dead";
  }
}

/** The payload with secret fields replaced, as stored once the message is sent. */
export function redact(payload: Readonly<Record<string, unknown>>, fields: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = { ...payload };
  for (const field of fields) if (field in out) out[field] = REDACTED;
  return out;
}
