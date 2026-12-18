import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ForbiddenError } from "@/server/lib/errors";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { addDaysToIsoDate, DAY_MS, toColomboDate } from "@/server/lib/time";
import type { DeadlineOrder, OrderMaintenanceRepository, OrderRef, ReviewLinkSource } from "./maintenance-ports";
import type { OrderStage } from "./ports";
import type { StaffOrderWriter } from "./staff-ports";

export interface OrderFollowUpDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly maintenance: OrderMaintenanceRepository;
  readonly writes: StaffOrderWriter;
  readonly reviewLink: ReviewLinkSource;
}

/** A review request goes out this long after shipping (delivery is usually 1–3 days). */
export const REVIEW_REQUEST_DELAY_MS = 5 * DAY_MS;
/** Orders shipped longer ago than this are not asked any more (e.g. the link was set late). */
export const REVIEW_REQUEST_WINDOW_MS = 14 * DAY_MS;
/** The deadline digest covers occasions this many days ahead (and any already passed). */
export const DEADLINE_DAYS_AHEAD = 3;
/** Stages before production: work that can still be hurried. */
export const BEFORE_PRODUCTION: readonly OrderStage[] = ["new", "designing", "proof_sent"];
const DIGEST_MAX_ORDERS = 50;

/** Whole days from `today` to `date` (both YYYY-MM-DD); negative when it has passed. */
export function daysBetween(today: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}

/** Follow-ups the jobs send about orders (prompt 12): review requests and the deadline digest. */
export class OrderFollowUpService {
  constructor(private readonly d: OrderFollowUpDeps) {}

  /**
   * Queues one `review.request` per order shipped 5–14 days ago that hasn't been asked, only while the
   * owner has a Google review link set. Each is recorded as an `order.review_requested` event, so
   * an order is asked once. System actor only.
   * @throws ForbiddenError for any other actor.
   */
  async queueReviewRequests(rc: RequestContext, options: { readonly limit: number }): Promise<{ readonly queued: number; readonly enabled: boolean; readonly more: boolean }> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    if (!(await this.d.reviewLink.reviewLinkConfigured(this.d.db))) return { queued: 0, enabled: false, more: false };
    const now = this.d.clock.now().getTime();
    const window = { from: new Date(now - REVIEW_REQUEST_WINDOW_MS), to: new Date(now - REVIEW_REQUEST_DELAY_MS), limit: options.limit };
    const due = await this.d.maintenance.dueForReviewRequest(this.d.db, window);
    for (const order of due) await this.requestReview(rc, order);
    return { queued: due.length, enabled: true, more: due.length >= options.limit };
  }

  /**
   * Queues one staff digest a day (Colombo date) of orders whose occasion is at most 3 days away, or
   * past, and that haven't reached production. Nothing is queued when there are none. System only.
   * @throws ForbiddenError for any other actor.
   */
  async queueDeadlineDigest(rc: RequestContext): Promise<{ readonly orders: number; readonly queued: boolean }> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const today = toColomboDate(this.d.clock.now());
    const until = addDaysToIsoDate(today, DEADLINE_DAYS_AHEAD);
    const due = await this.d.maintenance.upcomingDeadlines(this.d.db, { until, stages: BEFORE_PRODUCTION, limit: DIGEST_MAX_ORDERS });
    if (due.length === 0) return { orders: 0, queued: false };
    await this.d.tx.run((tx) => this.d.outbox.enqueue(tx, {
      type: "alert.deadline_digest",
      payload: { date: today, orders: due.map((order) => digestLine(order, today)) },
      dedupeKey: `alert.deadline_digest:${today}`,
    }));
    return { orders: due.length, queued: true };
  }

  private async requestReview(rc: RequestContext, order: OrderRef): Promise<void> {
    await this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      await this.d.writes.addEvent(tx, { id: this.d.random.uuid(), orderId: order.id, type: "order.review_requested", rc, data: {}, now });
      await this.d.audit.record(tx, rc, { action: "order.review_requested", entityType: "order", entityId: order.id });
      await this.d.outbox.enqueue(tx, { type: "review.request", payload: { orderId: order.id, number: order.number }, dedupeKey: `review.request:${order.id}` });
    });
  }
}

function digestLine(order: DeadlineOrder, today: string): { readonly number: string; readonly neededBy: string; readonly daysLeft: number; readonly stage: OrderStage } {
  return { number: order.number, neededBy: order.neededBy, daysLeft: daysBetween(today, order.neededBy), stage: order.stage };
}
