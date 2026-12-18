"use server";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import { MessageListInput, RetryMessageInput, type MessageLogDto } from "@/shared/schemas/notifications";

// The owner's message log (prompt 11). `auth: "staff"` needs an MFA-verified staff session before
// any work; the notifications module then allows the owner only.

/** One page of outbox messages, newest first, optionally one status. Owner only. */
export async function listMessagesAction(input: unknown): Promise<ActionResult<MessageLogDto>> {
  return performAction({
    name: "messages.list", schema: MessageListInput, auth: "staff",
    handler: ({ container, rc }, data) => container.notifications.messages.list(rc, data),
  }, input);
}

/** Queues a message that gave up again, and flushes the outbox. Owner only; audited. */
export async function retryMessageAction(input: unknown): Promise<ActionResult<{ readonly id: string }>> {
  return performAction({
    name: "messages.retry", notifies: true, schema: RetryMessageInput, auth: "staff",
    handler: ({ container, rc }, data) => container.notifications.messages.retry(rc, data),
  }, input);
}
