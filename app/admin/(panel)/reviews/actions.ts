"use server";
import { revalidatePath } from "next/cache";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import { SetReviewHiddenInput } from "@/shared/schemas/reviews";

// Admin → Reviews (ADR 0036). Staff session required; the service allows the owner only, audits the
// change and purges the product's cached reviews.

/** Hides a review from the shop, or shows it again. */
export async function setReviewHiddenAction(input: unknown): Promise<ActionResult<null>> {
  const result = await performAction({
    name: "reviews.set_hidden", schema: SetReviewHiddenInput, auth: "staff",
    handler: async ({ container, rc }, data) => {
      await container.reviews.admin.setHidden(rc, data);
      return null;
    },
  }, input);
  if (result.ok) revalidatePath("/admin/reviews");
  return result;
}
