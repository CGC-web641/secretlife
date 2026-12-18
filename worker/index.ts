import { withSentry } from "@sentry/cloudflare";
import openNext from "#open-next-worker";
import { sentryOptions } from "@/server/container";
import { createScheduledHandler } from "./scheduled";

// Custom Worker entry (wrangler.jsonc `main`): OpenNext's generated handler serves every request,
// and `scheduled()` runs the jobs for Cloudflare cron triggers (prompt 12, ADR 0019).
// `withSentry` (prompt 15) reports uncaught errors from both; it stays disabled without SENTRY_DSN,
// and every event passes the scrubber in server/adapters/error-tracking/sentry-scrub.ts.

const worker = {
  fetch: openNext.fetch,
  scheduled: createScheduledHandler(),
};

export default withSentry((env: Readonly<Record<string, unknown>>) => sentryOptions(env), worker);
