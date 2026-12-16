import { cronMethodNotAllowed, cronRoute } from "@/server/http/cron-route";

/** VPS fallback for the scheduled jobs (bearer CRON_SECRET; disabled unless CRON_HTTP_ENABLED=true). */
export const POST = cronRoute();
export const GET = cronMethodNotAllowed;
export const PUT = cronMethodNotAllowed;
export const PATCH = cronMethodNotAllowed;
export const DELETE = cronMethodNotAllowed;
