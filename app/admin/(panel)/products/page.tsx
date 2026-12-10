import { ProductsManager } from "@/features/catalog-admin";
import { requireAdminPage } from "@/server/http/next-admin";

export default async function ProductsPage() {
  await requireAdminPage();
  return <ProductsManager />;
}
