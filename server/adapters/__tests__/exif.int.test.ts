import { join } from "node:path";
import exifr from "exifr";
import encode, { init } from "@jsquash/jpeg/encode.js";
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { JsquashImageProcessor } from "@/server/adapters/image/jsquash";
import { nodeJsquashWasm } from "@/server/adapters/image/jsquash-node-loader";
import { withExif } from "@/tests/fixtures/images";

// The real WebAssembly adapter in Node: the uploaded photo's GPS position must not survive.

const images = new JsquashImageProcessor(nodeJsquashWasm(process.cwd()));
const W = 300;
const H = 200;
let base: Uint8Array;

/** Left half red, right half blue, so a rotation is visible in the corner pixels. */
async function twoTone(): Promise<Uint8Array> {
  await init(await WebAssembly.compile(await readFile(join(process.cwd(), "node_modules/@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm"))));
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const red = i % W < W / 2;
    data.set([red ? 255 : 0, 0, red ? 0 : 255, 255], i * 4);
  }
  return new Uint8Array(await encode({ data, width: W, height: H, colorSpace: "srgb" } as ImageData, { quality: 95 }));
}

beforeAll(async () => {
  base = await twoTone();
});

describe("JsquashImageProcessor (real WASM)", () => {
  it("removes EXIF and GPS from a photo that had them", async () => {
    const photo = withExif(base, 1);
    expect(await exifr.gps(photo)).toMatchObject({ latitude: expect.closeTo(6.92, 2), longitude: expect.closeTo(79.86, 2) });

    const { bytes, info } = await images.reencode(photo, { format: "jpeg", quality: 92, maxDimension: 8000 });

    expect(info).toEqual({ format: "jpeg", width: W, height: H });
    expect(await exifr.gps(bytes)).toBeUndefined();
    // Only the JFIF header MozJPEG always writes remains: no EXIF, GPS, XMP, IPTC or ICC block.
    expect(await exifr.parse(bytes, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, icc: true, jfif: false })).toBeUndefined();
  });

  it("applies the orientation (6 = rotate 90° clockwise) and reports the upright size", async () => {
    const photo = withExif(base, 6);
    await expect(images.inspect(photo)).resolves.toEqual({ format: "jpeg", width: H, height: W });

    const { bytes, info } = await images.reencode(photo, { format: "jpeg", quality: 92 });

    expect(info).toMatchObject({ width: H, height: W });
    const upright = await images.inspect(bytes);
    expect(upright).toEqual({ format: "jpeg", width: H, height: W });
    // Red was on the left; after a clockwise turn it is on top.
    const decoded = await (await import("@jsquash/jpeg/decode.js")).default(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const at = (x: number, y: number) => decoded.data[(y * decoded.width + x) * 4] ?? 0;
    expect(at(H / 2, 5)).toBeGreaterThan(200); // top: red
    expect(at(H / 2, W - 5)).toBeLessThan(50); // bottom: blue
  });

  it("shrinks to the longest side and writes WebP thumbnails", async () => {
    const { bytes, info } = await images.reencode(base, { format: "webp", maxDimension: 150 });
    expect(info).toEqual({ format: "webp", width: 150, height: 100 });
    await expect(images.inspect(bytes)).resolves.toEqual({ format: "webp", width: 150, height: 100 });
  });

  it("says it can't decode HEIC (the uploads service refuses those)", () => {
    expect(images.decodes("heic")).toBe(false);
    expect(images.decodes("png")).toBe(true);
  });
});
