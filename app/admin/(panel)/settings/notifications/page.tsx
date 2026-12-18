import { permanentRedirect } from "next/navigation";
import { requireAdminPage } from "@/server/http/next-admin";

/** The message settings moved into the consolidated Settings area (prompt 13). Owner only, like the old page. */
export default async function NotificationSettingsPage(): Promise<never> {
  await requireAdminPage(["owner"]);
  permanentRedirect("/admin/settings#store");
}
