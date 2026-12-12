import "server-only";
import type { FieldErrors } from "@/server/lib/errors";
import { DescriptionSchema } from "@/shared/schemas/catalog";
import type { ProductLinks, ProductRecord } from "../ports";

/**
 * What a product needs before it can go live (prompt 04): at least one image, size and colour,
 * a description of 80+ characters, and photo slots for personalised frames. Returns the field
 * errors to show in the form, or null when it can be published.
 */
export function publishProblems(product: ProductRecord, links: ProductLinks): FieldErrors | null {
  const errors: Record<string, string[]> = {};
  const add = (field: string, message: string): void => {
    (errors[field] ??= []).push(message);
  };
  if (links.images.length === 0) add("images", "Add at least one image before publishing.");
  if (links.sizes.length === 0) add("sizes", "Offer at least one size before publishing.");
  if (links.colourIds.length === 0) add("colourIds", "Offer at least one frame colour before publishing.");
  const description = DescriptionSchema.safeParse(product.description);
  if (!description.success) add("details.description", description.error.issues[0]?.message ?? "Check the description.");
  if (product.kind === "personalised" && product.photoSlots < 1) add("details.photoSlots", "Personalised frames need at least one photo.");
  return Object.keys(errors).length > 0 ? (errors as FieldErrors) : null;
}
