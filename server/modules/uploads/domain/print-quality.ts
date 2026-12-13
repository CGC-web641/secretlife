import "server-only";

/** Below this many pixels per inch a print looks soft. */
export const MIN_PRINT_DPI = 150;

/**
 * True when the photo has fewer than 150 pixels per inch at the print size. Compares long side
 * with long side and short with short, because the designer can rotate the photo to fit.
 */
export function isLowResolution(pixels: { readonly width: number; readonly height: number }, print: { readonly widthIn: number; readonly heightIn: number }): boolean {
  const [pxLong, pxShort] = pixels.width >= pixels.height ? [pixels.width, pixels.height] : [pixels.height, pixels.width];
  const [inLong, inShort] = print.widthIn >= print.heightIn ? [print.widthIn, print.heightIn] : [print.heightIn, print.widthIn];
  return pxLong < inLong * MIN_PRINT_DPI || pxShort < inShort * MIN_PRINT_DPI;
}
