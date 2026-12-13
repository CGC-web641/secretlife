import "server-only";
import type { ReencodeOptions } from "@/server/adapters/image/types";
import type { BucketName } from "@/server/adapters/storage/types";
import type { AdminRole } from "@/server/domain/request-context";
import type { UploadOwnerInput, UploadPurpose } from "@/shared/schemas/uploads";

/** How one purpose is owned, verified and stored. One table instead of a switch per question. */
export interface PurposeRule {
  /** Owners the browser may name for this purpose. */
  readonly owners: readonly UploadOwnerInput["type"][];
  /** Staff roles that may upload; null for customer files (the visitor's cart or their own order). */
  readonly staffRoles: readonly AdminRole[] | null;
  /** Re-encoding for images (strips metadata). */
  readonly image: ReencodeOptions;
  /** Where the verified file lives. */
  readonly bucket: BucketName;
}

const PHOTO_JPEG: ReencodeOptions = { format: "jpeg", quality: 92, maxDimension: 8000 };

export const PURPOSE_RULES: Readonly<Record<UploadPurpose, PurposeRule>> = {
  photo: { owners: ["cart", "order"], staffRoles: null, image: PHOTO_JPEG, bucket: "private" },
  slip: { owners: ["order"], staffRoles: null, image: PHOTO_JPEG, bucket: "private" },
  proof: { owners: ["order"], staffRoles: ["owner", "designer"], image: PHOTO_JPEG, bucket: "private" },
  product_image: { owners: ["catalog"], staffRoles: ["owner"], image: { format: "webp", quality: 85, maxDimension: 2000 }, bucket: "public" },
  category_image: { owners: ["catalog"], staffRoles: ["owner"], image: { format: "webp", quality: 85, maxDimension: 2000 }, bucket: "public" },
};

/** Thumbnails for the admin grid and lightbox. */
export const THUMBNAIL: ReencodeOptions = { format: "webp", quality: 80, maxDimension: 400 };

/** Accepted pixel size on each side (below prints badly; above is a decompression risk). */
export const DIMENSION_LIMITS = { min: 200, max: 12_000 } as const;
