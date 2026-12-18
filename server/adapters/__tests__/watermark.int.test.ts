import { readFile } from "node:fs/promises";
import { join } from "node:path";
import encodeJpeg, { init as initJpegEncode } from "@jsquash/jpeg/encode.js";
import decodeWebp, { init as initWebpDecode } from "@jsquash/webp/decode.js";
import { beforeAll, describe, expect, it } from "vitest";
import { JsquashImageProcessor } from "@/server/adapters/image/jsquash";
import { nodeJsquashWasm } from "@/server/adapters/image/jsquash-node-loader";
import { sniffImageFormat } from "@/server/adapters/image/types";
import { drawWatermark, PROOF_WATERMARK } from "@/server/adapters/image/watermark";

// The real WebAssembly adapter in Node: proof previews are shrunk, WebP and visibly marked.

const images = new JsquashImageProcessor(nodeJsquashWasm(process.cwd()));
const wasm = (file: string) => readFile(join(process.cwd(), "node_modules/@jsquash", file)).then((bytes) => WebAssembly.compile(bytes));
const W = 2400;
const H = 1800;
let design: Uint8Array;

/** A smooth light gradient, like the pale background of many frame designs. */
async function gradient(): Promise<Uint8Array> {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const x = i % W;
    data.set([200 + Math.round((x / W) * 40), 190, 180, 255], i * 4);
  }
  return new Uint8Array(await encodeJpeg({ data, width: W, height: H, colorSpace: "srgb" } as ImageData, { quality: 92 }));
}

async function pixels(bytes: Uint8Array): Promise<ImageData> {
  return decodeWebp(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
}

/** Share of pixels whose colour moved by more than `threshold` on any channel. */
function changedShare(a: ImageData, b: ImageData, threshold = 40): number {
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const delta = Math.max(Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0)), Math.abs((a.data[i + 1] ?? 0) - (b.data[i + 1] ?? 0)), Math.abs((a.data[i + 2] ?? 0) - (b.data[i + 2] ?? 0)));
    if (delta > threshold) changed++;
  }
  return changed / (a.data.length / 4);
}

beforeAll(async () => {
  await initJpegEncode(await wasm("jpeg/codec/enc/mozjpeg_enc.wasm"));
  await initWebpDecode(await wasm("webp/codec/dec/webp_dec.wasm"));
  design = await gradient();
});

describe("JsquashImageProcessor.watermark (real WASM)", () => {
  it("shrinks the longest side to 1600 px and writes WebP", async () => {
    const { bytes, info } = await images.watermark(design, PROOF_WATERMARK, { maxDimension: 1600 });
    expect(info).toEqual({ format: "webp", width: 1600, height: 1200 });
    expect(sniffImageFormat(bytes)).toBe("webp");
    const decoded = await pixels(bytes);
    expect([decoded.width, decoded.height]).toEqual([1600, 1200]);
  });

  it("returns a different file from the original", async () => {
    const { bytes } = await images.watermark(design, PROOF_WATERMARK, { maxDimension: 1600 });
    expect(Buffer.from(bytes).equals(Buffer.from(design))).toBe(false);
  });

  it("marks pixels across the whole image: every quarter has watermark ink", async () => {
    const plain = await pixels((await images.reencode(design, { format: "webp", maxDimension: 1600, quality: 80 })).bytes);
    const marked = await pixels((await images.watermark(design, PROOF_WATERMARK, { maxDimension: 1600 })).bytes);
    expect(changedShare(plain, marked)).toBeGreaterThan(0.02);
    const quarter = (img: ImageData, qx: number, qy: number): ImageData => {
      const w = img.width / 2;
      const h = img.height / 2;
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) data.set(img.data.subarray(((qy * h + y) * img.width + qx * w) * 4, ((qy * h + y) * img.width + qx * w + w) * 4), y * w * 4);
      return { data, width: w, height: h, colorSpace: "srgb" } as ImageData;
    };
    for (const [qx, qy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      expect(changedShare(quarter(plain, qx, qy), quarter(marked, qx, qy))).toBeGreaterThan(0.01);
    }
  });
});

describe("drawWatermark", () => {
  it("darkens light pixels and lightens dark ones, leaving the input untouched", () => {
    const light = { data: new Uint8ClampedArray(400 * 400 * 4).fill(250), width: 400, height: 400 };
    const dark = { data: new Uint8ClampedArray(400 * 400 * 4).fill(10), width: 400, height: 400 };
    const markedLight = drawWatermark(light, PROOF_WATERMARK);
    const markedDark = drawWatermark(dark, PROOF_WATERMARK);
    expect(markedLight.data.reduce((min, v) => Math.min(min, v), 255)).toBeLessThan(200);
    expect(markedDark.data.reduce((max, v, i) => (i % 4 === 3 ? max : Math.max(max, v)), 0)).toBeGreaterThan(100);
    expect(light.data.every((v) => v === 250)).toBe(true);
  });
});
