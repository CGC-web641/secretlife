import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Defaults for now. Add an incremental cache (R2/KV) when ISR pages need to persist
// across deploys; see the SEO guide for which pages revalidate.
export default defineCloudflareConfig({});
