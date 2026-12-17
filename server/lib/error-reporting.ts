import "server-only";
import type { LogFields, Logger } from "@/server/lib/logger";

/**
 * Sends error-level events to an error tracker (Sentry in production, prompt 15). Implementations
 * must scrub personal data themselves; callers pass the same fields they log.
 */
export interface ErrorReporter {
  report(event: string, fields: LogFields): void;
}

/**
 * Logger decorator: every `error()` entry is also reported. The choke points (`handleRoute`,
 * `runAction`, the job runner) already log each unexpected failure exactly once at error level,
 * so this captures every 5xx without touching them. 4xx outcomes log at info and are not sent.
 */
export class ReportingLogger implements Logger {
  constructor(
    private readonly inner: Logger,
    private readonly reporter: ErrorReporter,
    private readonly bindings: LogFields = {},
  ) {}

  debug(event: string, fields?: LogFields): void {
    this.inner.debug(event, fields);
  }

  info(event: string, fields?: LogFields): void {
    this.inner.info(event, fields);
  }

  warn(event: string, fields?: LogFields): void {
    this.inner.warn(event, fields);
  }

  error(event: string, fields?: LogFields): void {
    this.inner.error(event, fields);
    try {
      this.reporter.report(event, { ...this.bindings, ...fields });
    } catch (error) {
      // Reporting is best-effort: a tracker outage must not turn into a failed request.
      this.inner.warn("error_reporting.failed", { event, error });
    }
  }

  child(bindings: LogFields): Logger {
    return new ReportingLogger(this.inner.child(bindings), this.reporter, { ...this.bindings, ...bindings });
  }
}

/** Records reports in memory so tests can assert on them. */
export class MemoryErrorReporter implements ErrorReporter {
  readonly reports: { event: string; fields: LogFields }[] = [];

  report(event: string, fields: LogFields): void {
    this.reports.push({ event, fields });
  }
}
