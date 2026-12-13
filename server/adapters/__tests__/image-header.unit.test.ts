import { describe, expect, it } from "vitest";
import { jpegDimensions, jpegOrientation, pngDimensions, webpDimensions } from "@/server/adapters/image/header";
import { applyOrientation } from "@/server/adapters/image/orientation";
import { withExif } from "@/tests/fixtures/images";

const be16 = (v: number): number[] => [(v >> 8) & 255, v & 255];
const be32 = (v: number): number[] => [...be16(v >>> 16), ...be16(v & 0xffff)];
const le16 = (v: number): number[] => [v & 255, (v >> 8) & 255];
const le24 = (v: number): number[] => [...le16(v & 0xffff), (v >> 16) & 255];
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

/** SOI, an APP0 segment, then a SOF0 with the given size. */
function jpeg(width: number, height: number): Uint8Array {
  const app0 = [0xff, 0xe0, ...be16(16), ...ascii("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof0 = [0xff, 0xc0, ...be16(17), 8, ...be16(height), ...be16(width), 3, ...new Array<number>(9).fill(0)];
  return Uint8Array.from([0xff, 0xd8, ...app0, ...sof0, 0xff, 0xd9]);
}

const png = (width: number, height: number): Uint8Array =>
  Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), ...ascii("IHDR"), ...be32(width), ...be32(height), 8, 6, 0, 0, 0]);

function webp(chunk: "VP8 " | "VP8L" | "VP8X", width: number, height: number): Uint8Array {
  const out = new Uint8Array(40);
  out.set([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"), ...ascii(chunk)]);
  if (chunk === "VP8X") out.set([...le24(width - 1), ...le24(height - 1)], 24);
  if (chunk === "VP8 ") out.set([...le16(width), ...le16(height)], 26);
  if (chunk === "VP8L") {
    const bits = (width - 1) | ((height - 1) << 14);
    out.set([0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >>> 24) & 255], 20);
  }
  return out;
}

describe("image headers", () => {
  it("reads JPEG dimensions from the start-of-frame segment", () => {
    expect(jpegDimensions(jpeg(4032, 3024))).toEqual({ width: 4032, height: 3024 });
    expect(jpegDimensions(Uint8Array.from([0xff, 0xd8, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(jpegDimensions(Uint8Array.from([0xff, 0xd8]))).toBeNull();
  });

  it("reads PNG dimensions from IHDR", () => {
    expect(pngDimensions(png(1200, 800))).toEqual({ width: 1200, height: 800 });
    expect(pngDimensions(png(1, 1).subarray(0, 20))).toBeNull();
  });

  it("reads lossy, lossless and extended WebP dimensions", () => {
    expect(webpDimensions(webp("VP8 ", 640, 480))).toEqual({ width: 640, height: 480 });
    expect(webpDimensions(webp("VP8L", 1000, 750))).toEqual({ width: 1000, height: 750 });
    expect(webpDimensions(webp("VP8X", 5000, 4000))).toEqual({ width: 5000, height: 4000 });
    expect(webpDimensions(new Uint8Array(10))).toBeNull();
    const unknown = webp("VP8X", 1, 1);
    unknown.set(ascii("ALPH"), 12);
    expect(webpDimensions(unknown)).toBeNull();
  });

  it("reads the EXIF orientation, defaulting to 1", () => {
    expect(jpegOrientation(jpeg(10, 10))).toBe(1);
    for (const o of [1, 3, 6, 8]) expect(jpegOrientation(withExif(jpeg(10, 10), o))).toBe(o);
    expect(jpegOrientation(withExif(jpeg(10, 10), 9))).toBe(1);
  });
});

describe("applyOrientation", () => {
  // A 3×2 image whose pixels are numbered 1..6 (one byte per pixel channel R; G, B, A zero).
  //   1 2 3
  //   4 5 6
  const image = { width: 3, height: 2, data: Uint8ClampedArray.from([1, 2, 3, 4, 5, 6].flatMap((v) => [v, 0, 0, 0])) };
  const grid = (p: { width: number; data: Uint8ClampedArray }): number[][] => {
    const reds = [...p.data].filter((_, i) => i % 4 === 0);
    return Array.from({ length: reds.length / p.width }, (_, y) => reds.slice(y * p.width, (y + 1) * p.width));
  };

  it("leaves an upright image alone", () => {
    expect(applyOrientation(image, 1)).toBe(image);
    expect(applyOrientation(image, 0)).toBe(image);
  });

  it.each([
    [2, [[3, 2, 1], [6, 5, 4]]],
    [3, [[6, 5, 4], [3, 2, 1]]],
    [4, [[4, 5, 6], [1, 2, 3]]],
    [5, [[1, 4], [2, 5], [3, 6]]],
    [6, [[4, 1], [5, 2], [6, 3]]],
    [7, [[6, 3], [5, 2], [4, 1]]],
    [8, [[3, 6], [2, 5], [1, 4]]],
  ])("orientation %i", (orientation, expected) => {
    const out = applyOrientation(image, orientation);
    expect(grid(out)).toEqual(expected);
    expect(out.width).toBe(expected[0]?.length);
  });
});
