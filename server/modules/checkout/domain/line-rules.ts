import "server-only";
import type { FieldErrors } from "@/server/lib/errors";
import type { CheckoutProductRecord } from "../ports";

/** Text fields that may be left empty (all others the product shows are required). */
export const OPTIONAL_TEXT_FIELDS: ReadonlySet<string> = new Set(["date", "message"]);

export interface CheckedLine {
  readonly photoUploadIds: readonly string[];
  readonly personalisation: Readonly<Record<string, string>>;
}

/**
 * Checks one cart line against its product (prompt 07): not sold out, exactly one photo per slot (wall art takes
 * none), personalisation keys limited to the product's text fields, and every required field filled.
 * Returns field errors keyed like `items.0.photoUploadIds`; empty when the line is fine.
 */
export function lineProblems(line: CheckedLine, product: CheckoutProductRecord, path: string): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  const add = (field: string, message: string): void => {
    (errors[`${path}.${field}`] ??= []).push(message);
  };
  if (product.soldOut) add("productId", `${product.name} is sold out. Remove it from your cart to continue.`);
  const photos = photoProblem(line, product);
  if (photos) add("photoUploadIds", photos);
  for (const key of Object.keys(line.personalisation)) {
    if (!product.textFields.includes(key)) add(`personalisation.${key}`, "This item doesn't have that text field.");
  }
  for (const field of product.textFields) {
    if (OPTIONAL_TEXT_FIELDS.has(field)) continue;
    if (!line.personalisation[field]?.trim()) add(`personalisation.${field}`, "Fill in this text for your frame.");
  }
  return errors;
}

function photoProblem(line: CheckedLine, product: CheckoutProductRecord): string | null {
  const slots = product.kind === "wall_art" ? 0 : product.photoSlots;
  if (line.photoUploadIds.length === slots) return null;
  return slots === 0 ? "This item doesn't take photos." : `Add ${slots} photo${slots === 1 ? "" : "s"} for this item.`;
}

/** Photo ids used by more than one slot or item in the same order. */
export function reusedPhotos(lines: readonly CheckedLine[]): FieldErrors {
  const seen = new Set<string>();
  const errors: Record<string, string[]> = {};
  lines.forEach((line, i) => {
    for (const id of line.photoUploadIds) {
      if (seen.has(id)) (errors[`items.${i}.photoUploadIds`] ??= []).push("Each photo can be used once. Upload it again for this item.");
      seen.add(id);
    }
  });
  return errors;
}
