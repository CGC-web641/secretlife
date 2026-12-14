import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { MessageLog } from "@/features/notifications";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { listMessagesAction, retryMessageAction } from "./actions";

export const metadata: Metadata = { title: "Messages" };

const ACTIONS = { list: listMessagesAction, retry: retryMessageAction };

export default async function MessagesPage() {
  await requireAdminPage(["owner"]);
  const initial = await loadAsAdmin((container, rc) => container.notifications.messages.list(rc, {}));
  return (
    <>
      <PageHeader title="Messages" subtitle="Emails the shop has sent or queued. Retry the ones that gave up. Owners only." />
      <MessageLog initial={initial} actions={ACTIONS} />
    </>
  );
}
