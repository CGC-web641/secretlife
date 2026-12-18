import "server-only";
import { after } from "next/server";
import { createFallbackLogger, createSystemContainer } from "@/server/container";

/** Messages sent right after a request; the job runner (every 5 minutes) delivers the rest. */
export const AFTER_REQUEST_BATCH = 5;

/**
 * Sends a few due outbox messages once the response is on its way (Next's `after`), so customers
 * get their email within seconds. Best effort: `after` isn't retried, and anything left is picked
 * up by the scheduled run. Never throws into the request.
 */
export function flushOutboxSoon(schedule: (work: () => Promise<void>) => void = after): void {
  try {
    schedule(async () => {
      const container = createSystemContainer("outbox.flush");
      try {
        await container.notifications.processor.process({ limit: AFTER_REQUEST_BATCH });
      } catch (error) {
        container.ports.log.error("outbox.flush_failed", { error });
      } finally {
        await container.dispose();
      }
    });
  } catch (error) {
    // Outside a request scope (e.g. a unit test) there is nothing to schedule on.
    createFallbackLogger().warn("outbox.flush_not_scheduled", { error });
  }
}
