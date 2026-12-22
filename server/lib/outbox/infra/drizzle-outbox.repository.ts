import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Tx } from "@/server/db/client";
import { outbox } from "@/server/db/schema";
import type { BulkOutbox, Outbox, OutboxMessage } from "@/server/lib/outbox/outbox";

/** Rows per INSERT, well under Postgres' limit on bound parameters. */
const CHUNK = 500;

export class DrizzleOutbox implements Outbox, BulkOutbox {
  constructor(
    private readonly clock: Clock,
    private readonly random: Random,
  ) {}

  async enqueue(tx: Tx, message: OutboxMessage): Promise<void> {
    await this.enqueueMany(tx, [message]);
  }

  async enqueueMany(tx: Tx, messages: readonly OutboxMessage[]): Promise<void> {
    const now = this.clock.now();
    for (let i = 0; i < messages.length; i += CHUNK) {
      const rows = messages.slice(i, i + CHUNK).map((message) => ({
        id: this.random.uuid(),
        type: message.type,
        payload: { ...message.payload },
        status: "pending" as const,
        attempts: 0,
        nextAttemptAt: message.notBefore ?? now,
        dedupeKey: message.dedupeKey ?? null,
        createdAt: now,
      }));
      await tx.insert(outbox).values(rows).onConflictDoNothing({ target: outbox.dedupeKey });
    }
  }
}
