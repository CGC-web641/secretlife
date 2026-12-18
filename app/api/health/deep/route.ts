import { deepHealthRoute } from "@/server/http/deep-health-route";

// @guard: Authorization: Bearer CRON_SECRET (constant-time), for the external uptime monitor
/** Deep uptime check: the database and object storage (see the handler). */
export const GET = deepHealthRoute();
