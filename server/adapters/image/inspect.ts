import "server-only";
import { jpegDimensions, jpegOrientation, pngDimensions, webpDimensions, type Dimensions } from "./header";
import { sniffImageFormat, type ImageFormat, type ImageInfo } from "./types";

const DIMENSIONS: Record<Exclude<ImageFormat, "heic">, (bytes: Uint8Array) => Dimensions | null> = {
  jpeg: jpegDimensions,
  png: pngDimensions,
  webp: webpDimensions,
};

/** Format and upright size from the file header alone; null when it isn't a JPEG, PNG or WebP. */
export function readImageInfo(bytes: Uint8Array): ImageInfo | null {
  const format = sniffImageFormat(bytes);
  if (!format || format === "heic") return null;
  const size = DIMENSIONS[format](bytes);
  if (!size || size.width <= 0 || size.height <= 0) return null;
  // Orientations 5–8 store the image on its side: report the upright size.
  const swap = format === "jpeg" && jpegOrientation(bytes) >= 5;
  return { format, width: swap ? size.height : size.width, height: swap ? size.width : size.height };
}
