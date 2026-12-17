import { describe, expect, it } from "vitest";
import { MemoryErrorReporter, ReportingLogger, type ErrorReporter } from "@/server/lib/error-reporting";
import { MemoryLogger } from "@/server/lib/logger";

describe("ReportingLogger", () => {
  it("reports error-level entries with the child bindings and still logs them", () => {
    const inner = new MemoryLogger();
    const reporter = new MemoryErrorReporter();
    const log = new ReportingLogger(inner, reporter).child({ requestId: "r-1" });

    log.error("http.request_failed", { route: "orders.status" });

    expect(reporter.reports).toEqual([{ event: "http.request_failed", fields: { requestId: "r-1", route: "orders.status" } }]);
    expect(inner.entries).toEqual([{ level: "error", event: "http.request_failed", fields: { requestId: "r-1", route: "orders.status" } }]);
  });

  it("does not report debug, info or warn entries (4xx rejections log at info)", () => {
    const reporter = new MemoryErrorReporter();
    const log = new ReportingLogger(new MemoryLogger(), reporter);

    log.debug("a");
    log.info("http.request_rejected");
    log.warn("c");

    expect(reporter.reports).toEqual([]);
  });

  it("keeps the request going when the reporter throws, and logs a warning instead", () => {
    const inner = new MemoryLogger();
    const broken: ErrorReporter = {
      report: () => {
        throw new Error("tracker down");
      },
    };
    const log = new ReportingLogger(inner, broken);

    expect(() => log.error("jobs.cron_failed")).not.toThrow();
    expect(inner.entries.map((entry) => `${entry.level}:${entry.event}`)).toEqual(["error:jobs.cron_failed", "warn:error_reporting.failed"]);
  });
});
