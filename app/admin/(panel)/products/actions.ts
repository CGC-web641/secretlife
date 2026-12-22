"use server";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import type { ProductSaveResultDto } from "@/shared/catalog";
import { IdInput, SaveProductInput, SetStatusInput } from "@/shared/schemas/catalog";

// Catalogue actions for "Frames & Wall Art" (prompt 04). Staff session required before any work;
// every service method checks again that the caller is the owner (designers get 403) and purges
// the public pages it changed. Inputs are plain objects (arrays of sizes, images, subcategories).

/** The product form: details, links and status in one transaction. Larger body for the description and lists. */
export async function saveProductAction(input: unknown): Promise<ActionResult<ProductSaveResultDto>> {
  return performAction({
    name: "catalog.product.save", schema: SaveProductInput, auth: "staff", maxBytes: 48 * 1024,
    handler: ({ container, rc }, data) => container.catalog.products.save(rc, data),
  }, input);
}

export async function setProductStatusAction(input: unknown): Promise<ActionResult<void>> {
  return performAction({
    name: "catalog.product.set_status", schema: SetStatusInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.products.setStatus(rc, data),
  }, input);
}

export async function archiveProductAction(input: unknown): Promise<ActionResult<void>> {
  return performAction({
    name: "catalog.product.archive", schema: IdInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.products.archive(rc, data),
  }, input);
}

export async function duplicateProductAction(input: unknown): Promise<ActionResult<{ readonly id: string; readonly slug: string }>> {
  return performAction({
    name: "catalog.product.duplicate", schema: IdInput, auth: "staff",
    handler: ({ container, rc }, data) => container.catalog.products.duplicate(rc, data),
  }, input);
}
