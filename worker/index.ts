import openNext from "#open-next-worker";
import { createScheduledHandler } from "./scheduled";

// Custom Worker entry (wrangler.jsonc `main`): OpenNext's generated handler serves every request,
// and `scheduled()` runs the jobs for Cloudflare cron triggers (prompt 12, ADR 0019).

const worker = {
  fetch: openNext.fetch,
  scheduled: createScheduledHandler(),
};

export default worker;
