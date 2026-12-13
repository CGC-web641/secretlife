import "server-only";

/** RGBA pixels, as the codecs produce them (structurally the DOM `ImageData`). */
export interface Pixels {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

type SourceOf = (x: number, y: number, w: number, h: number) => readonly [number, number];

/**
 * For each EXIF orientation, where the output pixel (x, y) comes from in the stored image.
 * 5–8 swap width and height.
 */
const SOURCES: Readonly<Record<number, SourceOf>> = {
  2: (x, y, w) => [w - 1 - x, y],
  3: (x, y, w, h) => [w - 1 - x, h - 1 - y],
  4: (x, y, _w, h) => [x, h - 1 - y],
  5: (x, y) => [y, x],
  6: (x, y, _w, h) => [y, h - 1 - x],
  7: (x, y, w, h) => [w - 1 - y, h - 1 - x],
  8: (x, y, w) => [w - 1 - y, x],
};

/** Turns stored pixels upright according to the EXIF orientation (1 = already upright). */
export function applyOrientation(image: Pixels, orientation: number): Pixels {
  const source = SOURCES[orientation];
  if (!source) return image;
  const { width: w, height: h } = image;
  const swap = orientation >= 5;
  const outW = swap ? h : w;
  const outH = swap ? w : h;
  const input = new Uint32Array(image.data.buffer, image.data.byteOffset, w * h);
  const output = new Uint32Array(outW * outH);
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const [sx, sy] = source(x, y, w, h);
      output[y * outW + x] = input[sy * w + sx] ?? 0;
    }
  }
  return { data: new Uint8ClampedArray(output.buffer), width: outW, height: outH };
}
