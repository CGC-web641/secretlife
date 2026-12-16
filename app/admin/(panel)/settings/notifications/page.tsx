import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { NotificationSettingsForm } from "@/features/notifications";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { updateNotificationSettingsAction } from "../actions";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationSettingsPage() {
  await requireAdminPage(["owner"]);
  const initial = await loadAsAdmin((container, rc) => container.settings.notifications.get(rc));
  return (
    <>
      <PageHeader title="Notifications" subtitle="Where customers' replies go, the shop's WhatsApp number, review requests and quiet hours. Owners only." />
      <NotificationSettingsForm initial={initial} save={updateNotificationSettingsAction} />
    </>
  );
}
