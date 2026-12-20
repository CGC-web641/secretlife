import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import { AppError, InternalError } from "@/server/lib/errors";
import type { Logger } from "@/server/lib/logger";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { JOB_MESSAGE_TYPES } from "./catalog";
import { afterFailure, PROCESSING_LEASE_MS } from "./domain/schedule";
import type { OutboxRecord, OutboxStore } from "./ports";

export interface JobMessageProcessorDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly log: Logger;
  readonly outbox: Outbox;
  readonly store: OutboxStore;
}

/** Does the work a job message stands for. Throwing means "try again later". */
export type JobMessageHandler = (payload: Readonly<Record<string, unknown>>) => Promise<void>;

export interface DrainResult {
  readonly done: number;
  readonly retrying: number;
  readonly dead: number;
}

const ERROR_MAX = 200;

const errorSummary = (error: unknown): string =>
  error instanceof AppError ? `${error.name}: ${error.message}`.slice(0, ERROR_MAX) : error instanceof Error ? error.name : "Error";

/**
 * Outbox rows that stand for work rather than email (`JOB_MESSAGE_TYPES`, e.g.
 * `payment.retrieval_check`): the jobs claim them here, with the same lease, backoff and dead
 * handling as email delivery, and hand each payload to their handler.
 */
export class JobMessageProcessor {
  constructor(private readonly d: JobMessageProcessorDeps) {}

  /**
   * Claims up to `limit` due messages of `type` and runs `handle` on each, outside any transaction.
   * System work, called by the job runner. `alertOnDead: false` for bulk work, where one alert per
   * message would flood the owner.
   * @throws InternalError when `type` isn't a job message type.
   */
  async drain(type: string, handle: JobMessageHandler, options: { readonly limit: number; readonly alertOnDead?: boolean }): Promise<DrainResult> {
    if (!JOB_MESSAGE_TYPES.includes(type)) throw new InternalError(`${type} is not a job message type`);
    const now = this.d.clock.now();
    const leaseUntil = new Date(now.getTime() + PROCESSING_LEASE_MS);
    const rows = await this.d.tx.run((tx) => this.d.store.claimDue(tx, { now, limit: options.limit, leaseUntil, skipTypes: [], onlyTypes: [type] }));
    const result = { done: 0, retrying: 0, dead: 0 };
    for (const row of rows) result[await this.run(row, handle, options.alertOnDead ?? true)] += 1;
    return result;
  }

  /** How many messages of `type` were finished at or after `since` (the campaigns' daily limit). System work. */
  async doneSince(type: string, since: Date): Promise<number> {
    return this.d.store.countSentSince(this.d.db, type, since);
  }

  private async run(row: OutboxRecord, handle: JobMessageHandler, alertOnDead: boolean): Promise<keyof DrainResult> {
    try {
      await handle(row.payload);
      await this.d.store.markSent(this.d.db, row.id, { now: this.d.clock.now(), payload: row.payload });
      return "done";
    } catch (error) {
      return this.fail(row, error, alertOnDead);
    }
  }

  private async fail(row: OutboxRecord, error: unknown, alertOnDead: boolean): Promise<"retrying" | "dead"> {
    const now = this.d.clock.now();
    const attempts = row.attempts + 1;
    const outcome = afterFailure(attempts, now);
    const lastError = errorSummary(error);
    this.d.log.warn("outbox.job_message_failed", { messageId: row.id, type: row.type, attempts, status: outcome.status, error: lastError });
    if (outcome.status === "pending") {
      await this.d.store.markFailed(this.d.db, row.id, { attempts, status: "pending", nextAttemptAt: outcome.nextAttemptAt, lastError });
      return "retrying";
    }
    await this.d.tx.run(async (tx) => {
      await this.d.store.markFailed(tx, row.id, { attempts, status: "dead", nextAttemptAt: now, lastError });
      if (alertOnDead) await this.d.outbox.enqueue(tx, { type: "alert.outbox_dead", payload: { messageId: row.id, messageType: row.type }, dedupeKey: `alert.outbox_dead:${row.id}` });
    });
    return "dead";
  }
}
