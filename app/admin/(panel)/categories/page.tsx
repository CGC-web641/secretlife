import { CategoriesManager } from "@/features/catalog-admin";
import { requireAdminPage } from "@/server/http/next-admin";

export default async function CategoriesPage() {
  await requireAdminPage();
  return <CategoriesManager />;
}
