import "server-only";

/** Security events counted for the abuse alerts and the Overview tiles (prompt 17 step 5). */
export type SecurityEvent = "rate_limited" | "otp_sent";
export type SecurityCounts = Readonly<Partial<Record<SecurityEvent, number>>>;

/** Counts events in memory; never touches the database on the request path. */
export interface SecurityCounters {
  record(event: SecurityEvent): void;
  /** The buffered counts when a flush is due (and resets them), otherwise null. */
  takeDue(nowMs: number): SecurityCounts | null;
  /** Puts counts back after a failed flush, so they go out with the next one. */
  restore(counts: SecurityCounts): void;
}

/** One flush per isolate per minute at most: a flood costs one write a minute, not one per request. */
export const COUNTER_FLUSH_INTERVAL_MS = 60_000;

/** Per-isolate buffer (module state outlives a request; Workers isolates serve many). */
export class SecurityCounterBuffer implements SecurityCounters {
  private counts = new Map<SecurityEvent, number>();
  private lastFlushMs = Number.NEGATIVE_INFINITY;

  constructor(private readonly intervalMs = COUNTER_FLUSH_INTERVAL_MS) {}

  record(event: SecurityEvent): void {
    this.counts.set(event, (this.counts.get(event) ?? 0) + 1);
  }

  takeDue(nowMs: number): SecurityCounts | null {
    if (this.counts.size === 0 || nowMs - this.lastFlushMs < this.intervalMs) return null;
    this.lastFlushMs = nowMs;
    const out = Object.fromEntries(this.counts) as SecurityCounts;
    this.counts = new Map();
    return out;
  }

  restore(counts: SecurityCounts): void {
    for (const [event, n] of Object.entries(counts) as [SecurityEvent, number][]) this.counts.set(event, (this.counts.get(event) ?? 0) + n);
  }
}

/** The isolate's buffer, shared by every request container in this isolate. */
export const isolateSecurityCounters = new SecurityCounterBuffer();
