import { z } from "zod";

// Uploads (prompt 06), shared by the upload client and the sign/complete routes. Strict.

export const UPLOAD_PURPOSES = ["photo", "slip", "proof", "product_image", "category_image"] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

/** Content types the browser may declare, per purpose (the server checks the real bytes too). */
export const UPLOAD_TYPES: Readonly<Record<UploadPurpose, readonly string[]>> = {
  photo: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"],
  slip: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  proof: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  product_image: ["image/jpeg", "image/png", "image/webp"],
  category_image: ["image/jpeg", "image/png", "image/webp"],
};

const uuid = z.uuid("Choose a valid item.");

/** Who the file belongs to: the visitor's cart, an order, or the catalogue (staff only). */
export const UploadOwnerInput = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("cart") }),
  z.strictObject({ type: z.literal("order"), orderId: uuid }),
  z.strictObject({ type: z.literal("catalog") }),
]);
export type UploadOwnerInput = z.infer<typeof UploadOwnerInput>;

export const RequestUploadInput = z.strictObject({
  purpose: z.enum(UPLOAD_PURPOSES),
  contentType: z.string().trim().toLowerCase().max(100),
  contentLength: z.number().int().positive("The file is empty.").max(100 * 1024 * 1024, "The file is too large."),
  /** Kept for staff context only; never used in storage keys. */
  originalName: z.string().trim().min(1).max(255),
  owner: UploadOwnerInput,
});
export type RequestUploadInput = z.input<typeof RequestUploadInput>;

/** A print size in inches, to warn when a photo has too few pixels for it. */
export const PrintSizeInput = z.strictObject({
  widthIn: z.number().positive().max(120),
  heightIn: z.number().positive().max(120),
});
export type PrintSizeInput = z.infer<typeof PrintSizeInput>;

export const CompleteUploadInput = z.strictObject({ uploadId: uuid, printSize: PrintSizeInput.optional() });
export type CompleteUploadInput = z.input<typeof CompleteUploadInput>;

/** The photos still in the visitor's cart, and those just taken out of it. */
export const CartPhotosInput = z.strictObject({ keep: z.array(uuid).max(200), discard: z.array(uuid).max(200) });
export type CartPhotosInput = z.input<typeof CartPhotosInput>;

export interface CartPhotosDto {
  readonly kept: number;
  readonly discarded: number;
}

export const DownloadUrlInput = z.strictObject({ uploadId: uuid, variant: z.enum(["original", "thumb"]).default("original") });
export type DownloadUrlInput = z.input<typeof DownloadUrlInput>;

/** What the browser needs to PUT the file straight to storage. */
export interface SignedUploadDto {
  readonly uploadId: string;
  readonly url: string;
  readonly method: "PUT";
  /** Send exactly these headers with the PUT. */
  readonly headers: Readonly<Record<string, string>>;
  readonly expiresAt: string;
}

/** A verified upload. `quality` is set for images when a print size was given. */
export interface CompletedUploadDto {
  readonly uploadId: string;
  readonly mime: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly quality: { readonly lowResolution: boolean } | null;
}

export interface DownloadUrlDto {
  readonly url: string;
  /** Null for public catalogue images, which don't expire. */
  readonly expiresAt: string | null;
}
