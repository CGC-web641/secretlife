import "server-only";

/** Formats we can recognise from magic bytes. HEIC is recognised, but decoding it depends on the adapter. */
export type ImageFormat = "jpeg" | "png" | "webp" | "heic";
/** Formats we write (re-encoded photos and catalogue images, thumbnails). */
export type OutputFormat = "jpeg" | "webp";

export interface ImageInfo {
  readonly format: ImageFormat;
  readonly width: number;
  readonly height: number;
}

export interface ReencodeOptions {
  readonly format: OutputFormat;
  /** The longest side after re-encoding; smaller images are never enlarged. */
  readonly maxDimension?: number;
  /** 1–100. */
  readonly quality?: number;
}

/** Reads basic facts about an uploaded image. Returns null when the bytes aren't a supported image. */
export interface ImageInspector {
  inspect(bytes: Uint8Array): Promise<ImageInfo | null>;
  /** Whether `reencode` can read this format (HEIC needs a decoder not every platform has). */
  decodes(format: ImageFormat): boolean;
}

/**
 * Re-encodes an image: applies the EXIF orientation, strips all metadata (EXIF, GPS, XMP, ICC),
 * and optionally shrinks it. The output is a new file built from pixels only.
 */
export interface ImageReencoder {
  reencode(bytes: Uint8Array, options: ReencodeOptions): Promise<{ readonly bytes: Uint8Array; readonly info: ImageInfo }>;
}

/**
 * Makes the customer-facing preview of a design proof (prompt 10): the text drawn in repeated
 * diagonal rows across the image, shrunk to `maxDimension`, encoded as WebP. Never the print file.
 */
export interface ProofPreviewRenderer {
  watermark(bytes: Uint8Array, text: string, options: { readonly maxDimension: number }): Promise<{ readonly bytes: Uint8Array; readonly info: ImageInfo }>;
}

export type ImageProcessor = ImageInspector & ImageReencoder & ProofPreviewRenderer;

/** HEIF/HEIC `ftyp` major brands (iPhone photos use `heic`; bursts and sequences use the others). */
const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);

/** Magic-byte signatures: every (offset, bytes) part must match. */
const SIGNATURES: readonly { readonly format: Exclude<ImageFormat, "heic">; readonly parts: readonly (readonly [number, readonly number[]])[] }[] = [
  { format: "jpeg", parts: [[0, [0xff, 0xd8, 0xff]]] },
  { format: "png", parts: [[0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]]] },
  { format: "webp", parts: [[0, [0x52, 0x49, 0x46, 0x46]], [8, [0x57, 0x45, 0x42, 0x50]]] }, // "RIFF" … "WEBP"
];

function matchesAt(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return expected.every((byte, i) => bytes[offset + i] === byte);
}

function isHeif(bytes: Uint8Array): boolean {
  if (!matchesAt(bytes, 4, [0x66, 0x74, 0x79, 0x70])) return false; // "ftyp" box at offset 4
  return HEIF_BRANDS.has(String.fromCharCode(...bytes.subarray(8, 12)));
}

/** Detects the format from magic bytes only; never trusts the file name or declared MIME type. */
export function sniffImageFormat(bytes: Uint8Array): ImageFormat | null {
  if (isHeif(bytes)) return "heic";
  const match = SIGNATURES.find((signature) => signature.parts.every(([offset, expected]) => matchesAt(bytes, offset, expected)));
  return match?.format ?? null;
}
