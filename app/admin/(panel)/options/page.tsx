import { OptionsManager } from "@/features/catalog-admin";
import { requireAdminPage } from "@/server/http/next-admin";

export default async function OptionsPage() {
  await requireAdminPage();
  return <OptionsManager />;
}
