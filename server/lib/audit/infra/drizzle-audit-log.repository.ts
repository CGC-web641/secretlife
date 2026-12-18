import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Tx } from "@/server/db/client";
import { auditLog } from "@/server/db/schema";
import { actorRef, type RequestContext } from "@/server/domain/request-context";
import type { AuditEntry, AuditLog } from "@/server/lib/audit/audit-log";

export class DrizzleAuditLog implements AuditLog {
  constructor(
    private readonly clock: Clock,
    private readonly random: Random,
  ) {}

  async record(tx: Tx, rc: RequestContext, entry: AuditEntry): Promise<void> {
    const actor = actorRef(rc.actor);
    await tx.insert(auditLog).values({
      id: this.random.uuid(),
      occurredAt: this.clock.now(),
      actorType: actor.type,
      actorId: actor.id,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      requestId: rc.requestId,
      ip: rc.ip ?? null,
      userAgent: rc.userAgent ?? null,
      details: { ...entry.details },
    });
  }
}
