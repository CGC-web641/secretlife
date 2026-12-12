"use server";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import { DownloadUrlInput, type DownloadUrlDto } from "@/shared/schemas/uploads";

// Order media for staff (prompt 06). The service allows designers and owners, signs a 10-minute
// link named like `SL2052_item1_photo1.jpg` and audits `media.downloaded`.
// TODO(prompt-09): the orders board still uses mock data; wire its download buttons to this.

/** A short-lived link to a customer's photo, slip or proof (or its thumbnail). */
export async function getMediaDownloadUrlAction(input: unknown): Promise<ActionResult<DownloadUrlDto>> {
  return performAction({
    name: "uploads.download_url", schema: DownloadUrlInput, auth: "staff",
    handler: ({ container, rc }, data) => container.uploads.access.getDownloadUrl(rc, data),
  }, input);
}
