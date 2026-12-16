import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { UploadRepository } from "./ports";

/** Bank slips for the payments module (its `SlipUploads` port). */
export class OrderSlipLookup {
  constructor(private readonly uploads: Pick<UploadRepository, "find">) {}

  /** Whether `uploadId` is a verified slip that was uploaded for `orderId`. */
  async isVerifiedSlip(db: DbOrTx, uploadId: string, orderId: string): Promise<boolean> {
    const upload = await this.uploads.find(db, uploadId);
    return upload?.purpose === "slip" && upload.status === "verified" && upload.ownerType === "order" && upload.ownerRef === orderId;
  }
}
