import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { SecurityCounts, SecurityEvent } from "@/server/adapters/security-counters/buffer";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { SecurityTotalsDto } from "@/shared/schemas/dashboard";
import { ForbiddenError } from "@/server/lib/errors";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { parseCspReports, type CspReport } from "./domain/csp-report";
import type { CspReportRepository, SecurityCounterRepository } from "./ports";

/** Counter windows: 10 minutes, matching the flood rule. */
export const COUNTER_WINDOW_MS = 10 * 60_000;
const HOUR_MS = 60 * 60_000;
/** Prompt 17 step 5 thresholds. */
export const FLOOD_THRESHOLD = 1000;
export const OTP_SPIKE_THRESHOLD = 50;

export interface SecurityDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly outbox: Outbox;
  readonly reports: CspReportRepository;
  readonly counters: SecurityCounterRepository;
}

export type SecurityTotals = SecurityTotalsDto;

export const counterWindow = (now: Date): Date => new Date(Math.floor(now.getTime() / COUNTER_WINDOW_MS) * COUNTER_WINDOW_MS);

/** Stores CSP reports (deduplicated) and alerts the owner once per new directive (SEC-3.3). */
export class CspReportService {
  constructor(private readonly d: SecurityDeps) {}

  /**
   * Parses a browser's report body (either wire format) and records its CSP violations; anything
   * unrecognised is ignored. Anyone may report; the route limits size and rate.
   * @returns how many reports were recorded.
   */
  async receive(contentType: string, body: unknown): Promise<number> {
    const reports = parseCspReports(contentType, body);
    await this.record(reports);
    return reports.length;
  }

  /** Records cleaned reports: one row per directive/blocked/document triple, counted. */
  async record(reports: readonly CspReport[]): Promise<void> {
    for (const report of reports) {
      await this.d.tx.run(async (tx) => {
        const known = await this.d.reports.directiveSeen(tx, report.directive);
        await this.d.reports.upsert(tx, report, { id: this.d.random.uuid(), now: this.d.clock.now() });
        if (known) return;
        const blockedHost = report.blockedUri.startsWith("http") ? new URL(report.blockedUri).host : report.blockedUri;
        await this.d.outbox.enqueue(tx, {
          type: "alert.csp_new_directive",
          payload: { directive: report.directive, blockedHost: blockedHost.slice(0, 120) },
          dedupeKey: `alert.csp_new_directive:${report.directive}`,
        });
      });
    }
  }
}

/** The counters behind the flood and OTP-spike alerts and the Overview's security tiles. */
export class SecurityCounterService {
  constructor(private readonly d: SecurityDeps) {}

  /** Adds an isolate's buffered counts to the current window. System only. @throws ForbiddenError otherwise. */
  async flush(rc: RequestContext, counts: SecurityCounts): Promise<void> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const window = counterWindow(this.d.clock.now());
    for (const [event, n] of Object.entries(counts) as [SecurityEvent, number][]) {
      if (n > 0) await this.d.counters.add(this.d.db, event, window, n);
    }
  }

  /** Totals for the staff Overview. Staff only. @throws ForbiddenError for anyone else. */
  async totals(rc: RequestContext): Promise<SecurityTotals> {
    if (rc.actor.type !== "admin") throw new ForbiddenError();
    const now = this.d.clock.now().getTime();
    const [rateLimited24h, otpSentLastHour] = await Promise.all([
      this.d.counters.sumSince(this.d.db, "rate_limited", new Date(now - 24 * HOUR_MS)),
      this.d.counters.sumSince(this.d.db, "otp_sent", counterWindow(new Date(now - HOUR_MS))),
    ]);
    return { rateLimited24h, otpSentLastHour };
  }
}

/** Raises `security.flood` and `security.otp_spike`, each at most once an hour (prompt 17 step 5). */
export class SecurityAlertService {
  constructor(private readonly d: SecurityDeps) {}

  /** Checks the counters and queues alerts. System only. @throws ForbiddenError otherwise. */
  async check(rc: RequestContext): Promise<{ readonly flood: boolean; readonly otpSpike: boolean }> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const now = this.d.clock.now();
    const hour = Math.floor(now.getTime() / HOUR_MS);
    const [rejected, sent] = await Promise.all([
      this.d.counters.sumSince(this.d.db, "rate_limited", counterWindow(new Date(now.getTime() - COUNTER_WINDOW_MS))),
      this.d.counters.sumSince(this.d.db, "otp_sent", counterWindow(new Date(now.getTime() - HOUR_MS))),
    ]);
    const flood = rejected > FLOOD_THRESHOLD;
    const otpSpike = sent > OTP_SPIKE_THRESHOLD;
    if (!flood && !otpSpike) return { flood, otpSpike };
    await this.d.tx.run(async (tx) => {
      if (flood) await this.d.outbox.enqueue(tx, { type: "security.flood", payload: { rejected, minutes: 10 }, dedupeKey: `security.flood:${hour}` });
      if (otpSpike) await this.d.outbox.enqueue(tx, { type: "security.otp_spike", payload: { sent, minutes: 60 }, dedupeKey: `security.otp_spike:${hour}` });
    });
    return { flood, otpSpike };
  }
}
