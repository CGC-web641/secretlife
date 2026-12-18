import { cronMethodNotAllowed, cronRoute } from "@/server/http/cron-route";

// @guard: Authorization: Bearer CRON_SECRET (constant-time); 404 unless CRON_HTTP_ENABLED
// @schema: none (no body is read; the job name is checked against JOB_NAMES)
/** VPS fallback for the scheduled jobs (bearer CRON_SECRET; disabled unless CRON_HTTP_ENABLED=true). */
export const POST = cronRoute();
export const GET = cronMethodNotAllowed;
export const PUT = cronMethodNotAllowed;
export const PATCH = cronMethodNotAllowed;
export const DELETE = cronMethodNotAllowed;
