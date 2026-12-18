import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Tx } from "@/server/db/client";
import { outbox } from "@/server/db/schema";
import type { Outbox, OutboxMessage } from "@/server/lib/outbox/outbox";

export class DrizzleOutbox implements Outbox {
  constructor(
    private readonly clock: Clock,
    private readonly random: Random,
  ) {}

  async enqueue(tx: Tx, message: OutboxMessage): Promise<void> {
    const now = this.clock.now();
    await tx
      .insert(outbox)
      .values({
        id: this.random.uuid(),
        type: message.type,
        payload: { ...message.payload },
        status: "pending",
        attempts: 0,
        nextAttemptAt: message.notBefore ?? now,
        dedupeKey: message.dedupeKey ?? null,
        createdAt: now,
      })
      .onConflictDoNothing({ target: outbox.dedupeKey });
  }
}
