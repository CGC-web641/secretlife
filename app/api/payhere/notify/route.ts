import { notifyMethodNotAllowed, payhereNotifyRoute } from "@/server/http/payhere-notify-route";

/** PayHere's payment notification (server-to-server; signature-checked in the payments module). */
export const POST = payhereNotifyRoute();
export const GET = notifyMethodNotAllowed;
export const PUT = notifyMethodNotAllowed;
export const PATCH = notifyMethodNotAllowed;
export const DELETE = notifyMethodNotAllowed;
