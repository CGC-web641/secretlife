import "server-only";
import { after } from "next/server";
import { createSystemContainer, type Container } from "@/server/container";

/** Runs work after the response is sent (Next's `after`); swappable in tests. */
export type AfterResponse = (work: () => Promise<void>) => void;

/**
 * Writes the isolate's buffered security counts once a minute at most, after the response, as the
 * system. Never throws into the request: if nothing can be scheduled the counts are kept for later.
 */
export function flushSecurityCountersSoon(c: Container, schedule: AfterResponse = after): void {
  const counters = c.ports.securityCounters;
  const counts = counters.takeDue(c.ports.clock.now().getTime());
  if (!counts) return;
  try {
    schedule(async () => {
      const system = createSystemContainer("security.counters");
      try {
        await system.security.counters.flush(system.rc, counts);
      } catch (error) {
        counters.restore(counts);
        system.ports.log.warn("security.counters_flush_failed", { error });
      } finally {
        await system.dispose();
      }
    });
  } catch {
    // Outside a request scope (route tests, scripts) there is nothing to schedule on.
    counters.restore(counts);
  }
}
