import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ForbiddenError } from "@/server/lib/errors";
import { DAY_MS } from "@/server/lib/time";
import type { OrderMaintenanceRepository } from "./maintenance-ports";

export interface OrderRetentionDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly maintenance: OrderMaintenanceRepository;
}

/** Street addresses are kept this long after shipping (compliance rule: anonymise after 2 years). */
export const ADDRESS_RETENTION_MS = 730 * DAY_MS;

/**
 * Storage limitation for order records (PDPA, compliance rules §1): the order itself is kept for the
 * accounts, but its street address, apartment and postal code are removed 2 years after shipping.
 * City and district stay (they are needed for delivery statistics, not to find anyone).
 */
export class OrderRetentionService {
  constructor(private readonly d: OrderRetentionDeps) {}

  /**
   * Anonymises the addresses of up to `limit` orders shipped more than 2 years ago, each with an audit
   * row. Idempotent. System actor only.
   * @throws ForbiddenError for any other actor.
   */
  async anonymiseOldAddresses(rc: RequestContext, options: { readonly limit: number }): Promise<{ readonly anonymised: number; readonly more: boolean }> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const cutoff = new Date(this.d.clock.now().getTime() - ADDRESS_RETENTION_MS);
    const due = await this.d.maintenance.shippedWithAddressBefore(this.d.db, cutoff, options.limit);
    let anonymised = 0;
    for (const order of due) {
      const done = await this.d.tx.run(async (tx) => {
        if (!(await this.d.maintenance.anonymiseAddress(tx, order.id, this.d.clock.now()))) return false;
        await this.d.audit.record(tx, rc, { action: "order.address_anonymised", entityType: "order", entityId: order.id });
        return true;
      });
      if (done) anonymised += 1;
    }
    return { anonymised, more: due.length >= options.limit };
  }
}
