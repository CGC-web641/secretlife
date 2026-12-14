import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { MessageListInput, RetryMessageInput, type MessageLogDto, type MessageLogEntryDto } from "@/shared/schemas/notifications";
import type { NotificationGuard, OutboxRecord, OutboxStore } from "./ports";

export interface MessageLogDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly guard: NotificationGuard;
  readonly store: OutboxStore;
}

export const MESSAGE_PAGE_SIZE = 50;

/** The log shows the type, state and order number only: never the payload or a recipient. */
function toEntry(row: OutboxRecord): MessageLogEntryDto {
  const number = row.payload["number"];
  return {
    id: row.id, type: row.type, status: row.status, attempts: row.attempts,
    orderNumber: typeof number === "string" ? number : null,
    lastError: row.lastError, createdAt: row.createdAt.toISOString(), nextAttemptAt: row.nextAttemptAt.toISOString(), sentAt: row.sentAt?.toISOString() ?? null,
  };
}

/** The owner's "Messages" page (prompt 11): recent outbox rows and retries of dead ones. */
export class MessageLogService {
  constructor(private readonly d: MessageLogDeps) {}

  /** Newest first, 50 a page, optionally one status. Owner only. @throws UnauthorizedError, ForbiddenError, ValidationError. */
  async list(rc: RequestContext, raw: unknown): Promise<MessageLogDto> {
    await this.d.guard.requireRole(rc, "owner");
    const input = parseInput(MessageListInput, raw);
    const [rows, counts] = await Promise.all([
      this.d.store.list(this.d.db, { status: input.status, before: input.before ? { createdAt: new Date(input.before.createdAt), id: input.before.id } : undefined, limit: MESSAGE_PAGE_SIZE + 1 }),
      this.d.store.counts(this.d.db),
    ]);
    const page = rows.slice(0, MESSAGE_PAGE_SIZE);
    const last = page.at(-1);
    return { items: page.map(toEntry), nextBefore: rows.length > MESSAGE_PAGE_SIZE && last ? { createdAt: last.createdAt.toISOString(), id: last.id } : null, counts };
  }

  /**
   * Puts a dead message back in the queue with a fresh attempt count. Owner only; audited.
   * @throws UnauthorizedError, ForbiddenError, ValidationError, ConflictError (not dead).
   */
  async retry(rc: RequestContext, raw: unknown): Promise<{ readonly id: string }> {
    await this.d.guard.requireRole(rc, "owner");
    const { id } = parseInput(RetryMessageInput, raw);
    await this.d.tx.run(async (tx) => {
      if (!(await this.d.store.revive(tx, id, this.d.clock.now()))) throw new ConflictError("Only messages that gave up can be retried.");
      await this.d.audit.record(tx, rc, { action: "messages.retried", entityType: "outbox", entityId: id });
    });
    return { id };
  }
}
