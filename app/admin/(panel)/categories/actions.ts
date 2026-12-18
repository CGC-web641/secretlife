"use server";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import { CreateCategoryInput, IdInput, ReorderInput, SetFeaturedInput, SetVisibilityInput, UpdateCategoryInput } from "@/shared/schemas/catalog";

// "Occasions & Collections" actions (prompt 04). Staff session first; the service allows owners only.

export async function createCategoryAction(input: unknown): Promise<ActionResult<{ readonly id: string; readonly slug: string }>> {
  return performAction({
    name: "catalog.category.create", schema: CreateCategoryInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.categories.create(rc, data),
  }, input);
}

export async function updateCategoryAction(input: unknown): Promise<ActionResult<{ readonly id: string; readonly slug: string; readonly redirectedFrom: string | null }>> {
  return performAction({
    name: "catalog.category.update", schema: UpdateCategoryInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.categories.update(rc, data),
  }, input);
}

export async function reorderCategoriesAction(input: unknown): Promise<ActionResult<void>> {
  return performAction({
    name: "catalog.category.reorder", schema: ReorderInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.categories.reorder(rc, data),
  }, input);
}

export async function setCategoryVisibilityAction(input: unknown): Promise<ActionResult<void>> {
  return performAction({
    name: "catalog.category.set_visibility", schema: SetVisibilityInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.categories.setVisibility(rc, data),
  }, input);
}

export async function setCategoryFeaturedAction(input: unknown): Promise<ActionResult<void>> {
  return performAction({
    name: "catalog.category.set_featured", schema: SetFeaturedInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.categories.setFeatured(rc, data),
  }, input);
}

export async function deleteCategoryAction(input: unknown): Promise<ActionResult<void>> {
  return performAction({
    name: "catalog.category.delete", schema: IdInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.categories.delete(rc, data),
  }, input);
}
