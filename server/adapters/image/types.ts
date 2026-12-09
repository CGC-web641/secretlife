import "server-only";

export type ImageFormat = "jpeg" | "png" | "webp";

export interface ImageInfo {
  readonly format: ImageFormat;
  readonly width: number;
  readonly height: number;
}

/** Reads basic facts about an uploaded image. Returns null when the bytes aren't a supported image. */
export interface ImageInspector {
  inspect(bytes: Uint8Array): Promise<ImageInfo | null>;
}

/** Re-encodes an image, which strips EXIF/GPS metadata, optionally shrinking it. */
export interface ImageReencoder {
  reencode(
    bytes: Uint8Array,
    options: { readonly format: "jpeg" | "webp"; readonly maxDimension?: number; readonly quality?: number },
  ): Promise<{ readonly bytes: Uint8Array; readonly info: ImageInfo }>;
}

export type ImageProcessor = ImageInspector & ImageReencoder;

/** Magic-byte signatures: every (offset, bytes) part must match. */
const SIGNATURES: readonly { readonly format: ImageFormat; readonly parts: readonly (readonly [number, readonly number[]])[] }[] = [
  { format: "jpeg", parts: [[0, [0xff, 0xd8, 0xff]]] },
  { format: "png", parts: [[0, [0x89, 0x50, 0x4e, 0x47]]] },
  { format: "webp", parts: [[0, [0x52, 0x49, 0x46, 0x46]], [8, [0x57, 0x45, 0x42, 0x50]]] }, // "RIFF" … "WEBP"
];

function matchesAt(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return expected.every((byte, i) => bytes[offset + i] === byte);
}

/** Detects the format from magic bytes only; never trusts the file name or declared MIME type. */
export function sniffImageFormat(bytes: Uint8Array): ImageFormat | null {
  const match = SIGNATURES.find((signature) => signature.parts.every(([offset, expected]) => matchesAt(bytes, offset, expected)));
  return match?.format ?? null;
}
