import { ProductsManager } from "@/features/catalog-admin";
import { loadAsAdmin } from "@/server/http/next-admin";
import { archiveProductAction, duplicateProductAction, saveProductAction } from "./actions";

export default async function ProductsPage() {
  const data = await loadAsAdmin(async (c, rc) => {
    const [products, categories, options, library] = await Promise.all([
      c.catalog.products.list(rc), c.catalog.categories.list(rc), c.settings.options.listForAdmin(rc), c.catalog.products.imageLibrary(rc),
    ]);
    return { products, categories, options, library, canEdit: rc.actor.type === "admin" && rc.actor.role === "owner" };
  });
  return <ProductsManager {...data} actions={{ save: saveProductAction, archive: archiveProductAction, duplicate: duplicateProductAction }} />;
}
