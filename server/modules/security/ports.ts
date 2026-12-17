import "server-only";
import type { SecurityEvent } from "@/server/adapters/security-counters/buffer";
import type { DbOrTx } from "@/server/db/client";
import type { CspReport } from "./domain/csp-report";

export interface CspReportRepository {
  /** True when any report with this directive is already stored. */
  directiveSeen(db: DbOrTx, directive: string): Promise<boolean>;
  /** Inserts the report, or bumps its count and last-seen time when the same one exists. */
  upsert(db: DbOrTx, report: CspReport, at: { readonly id: string; readonly now: Date }): Promise<void>;
}

export interface SecurityCounterRepository {
  /** Adds `count` to the event's window (creating it). */
  add(db: DbOrTx, event: SecurityEvent, windowStart: Date, count: number): Promise<void>;
  /** The event's total over windows starting at or after `since`. */
  sumSince(db: DbOrTx, event: SecurityEvent, since: Date): Promise<number>;
}
