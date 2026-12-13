import "server-only";
import type { Pixels } from "./orientation";

// A diagonal, repeated text watermark drawn straight into RGBA pixels with a 5×7 bitmap font, so
// no font file or canvas is needed in a Worker. Only the characters of our watermark texts are
// defined; anything else is drawn as a gap.

const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  "·": [".....", ".....", ".....", "..#..", ".....", ".....", "....."],
};

const GLYPH_H = 7;
/** Each character takes 6 cells: 5 for the glyph, 1 for spacing. */
const ADVANCE = 6;
const ANGLE = -Math.PI / 6;
/** How strongly a watermark pixel replaces the image pixel. */
const ALPHA = 0.5;

/** One bit per (cell column, row) of the text line, true where the font has ink. */
function rasterise(text: string): { readonly bits: boolean[][]; readonly width: number } {
  const chars = [...text.toUpperCase()];
  const width = chars.length * ADVANCE;
  const bits = Array.from({ length: GLYPH_H }, (_, row) =>
    Array.from({ length: width }, (_, col) => GLYPHS[chars[Math.floor(col / ADVANCE)] ?? ""]?.[row]?.[col % ADVANCE] === "#"));
  return { bits, width };
}

/** Pulls a pixel toward dark grey on light areas and toward white on dark ones, so the mark always shows. */
function blend(data: Uint8ClampedArray, offset: number): void {
  const r = data[offset] ?? 0;
  const g = data[offset + 1] ?? 0;
  const b = data[offset + 2] ?? 0;
  const target = 0.299 * r + 0.587 * g + 0.114 * b > 140 ? 40 : 245;
  data[offset] = r + (target - r) * ALPHA;
  data[offset + 1] = g + (target - g) * ALPHA;
  data[offset + 2] = b + (target - b) * ALPHA;
}

const mod = (value: number, period: number): number => ((value % period) + period) % period;

/**
 * Returns a copy of `image` with `text` repeated in diagonal rows across the whole picture, at a
 * size that scales with the image (so cropping a corner still leaves the mark).
 */
export function drawWatermark(image: Pixels, text: string): Pixels {
  const { bits, width } = rasterise(text);
  const cell = Math.max(2, Math.round(Math.max(image.width, image.height) / 220));
  const periodU = (width + ADVANCE * 4) * cell;
  const periodV = GLYPH_H * cell * 5;
  const [cos, sin] = [Math.cos(ANGLE), Math.sin(ANGLE)];
  const data = new Uint8ClampedArray(image.data);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const v = -x * sin + y * cos;
      const row = Math.floor(v / periodV);
      const u = x * cos + y * sin + (row % 2) * (periodU / 2);
      const col = Math.floor(mod(u, periodU) / cell);
      const line = Math.floor(mod(v, periodV) / cell);
      if (bits[line]?.[col]) blend(data, (y * image.width + x) * 4);
    }
  }
  return { data, width: image.width, height: image.height };
}

/** The text on every customer-facing proof preview. */
export const PROOF_WATERMARK = "SECRET LIFE · PROOF";
