import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ForbiddenError } from "@/server/lib/errors";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { DAY_MS, toColomboDate } from "@/server/lib/time";
import type { PaymentRepository } from "./ports";

export interface SettlementDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly payments: PaymentRepository;
}

/** Payments listed in one summary; beyond this the email says how many more. */
export const SETTLEMENT_MAX_LINES = 200;

export interface SettlementSummary {
  readonly payments: number;
  readonly totalCents: number;
  readonly queued: boolean;
}

/**
 * The weekly settlement check (prompt 12). TODO(payhere-docs): PayHere's merchant portal shows
 * settlements, but no settlement report API is documented; until one is, the owner gets a weekly
 * list of the card payments we recorded (PayHere order id and amount) to compare by hand.
 */
export class SettlementService {
  constructor(private readonly d: SettlementDeps) {}

  /**
   * Queues the summary of card payments that succeeded in the 7 days before now, once per week
   * (deduped by the Colombo end date). No personal data: order ids and amounts only. System only.
   * @throws ForbiddenError for any other actor.
   */
  async queueWeeklySummary(rc: RequestContext): Promise<SettlementSummary> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const to = this.d.clock.now();
    const from = new Date(to.getTime() - 7 * DAY_MS);
    const paid = await this.d.payments.succeededAttempts(this.d.db, { from, to, limit: SETTLEMENT_MAX_LINES + 1 });
    const lines = paid.slice(0, SETTLEMENT_MAX_LINES);
    const totalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
    const week = { from: toColomboDate(from), to: toColomboDate(to) };
    await this.d.tx.run(async (tx) => {
      await this.d.outbox.enqueue(tx, {
        type: "alert.settlement_summary",
        payload: { ...week, payments: lines.length, totalCents, truncated: paid.length > SETTLEMENT_MAX_LINES, lines: lines.map((l) => ({ ...l })) },
        dedupeKey: `alert.settlement_summary:${week.to}`,
      });
      await this.d.audit.record(tx, rc, { action: "payment.settlement_summary_queued", entityType: "job", entityId: "settlement-check", details: { ...week, payments: lines.length, totalCents } });
    });
    return { payments: lines.length, totalCents, queued: true };
  }
}
