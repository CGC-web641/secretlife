import { CategoriesManager } from "@/features/catalog-admin";
import { loadAsAdmin } from "@/server/http/next-admin";
import { createCategoryAction, deleteCategoryAction, reorderCategoriesAction, setCategoryFeaturedAction, setCategoryVisibilityAction, updateCategoryAction } from "./actions";

export default async function CategoriesPage() {
  const { categories, library, canEdit } = await loadAsAdmin(async (c, rc) => ({
    categories: await c.catalog.categories.list(rc),
    library: await c.catalog.products.imageLibrary(rc),
    canEdit: rc.actor.type === "admin" && rc.actor.role === "owner",
  }));
  return (
    <CategoriesManager categories={categories} library={library} canEdit={canEdit}
      actions={{
        create: createCategoryAction, update: updateCategoryAction, reorder: reorderCategoriesAction,
        setVisibility: setCategoryVisibilityAction, setFeatured: setCategoryFeaturedAction, remove: deleteCategoryAction,
      }} />
  );
}
