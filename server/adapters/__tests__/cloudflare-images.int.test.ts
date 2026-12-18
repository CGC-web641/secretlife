import decodeWebp from "@jsquash/webp/decode.js";
import exifr from "exifr";
import { beforeAll, describe, expect, it } from "vitest";
import { CloudflareImagesProcessor, type ImagesBinding } from "@/server/adapters/image/cloudflare-images";
import { JsquashImageProcessor } from "@/server/adapters/image/jsquash";
import { nodeJsquashWasm } from "@/server/adapters/image/jsquash-node-loader";
import { encodePng } from "@/server/adapters/image/png-encode";
import { stripWebpMetadata } from "@/server/adapters/image/strip-metadata";
import { PROOF_WATERMARK } from "@/server/adapters/image/watermark";
import { ImageFileVerifier } from "@/server/modules/uploads/verifiers";
import { PURPOSE_RULES } from "@/server/modules/uploads/domain/purpose-rules";
import { InternalError } from "@/server/lib/errors";
import { withExif } from "@/tests/fixtures/images";

// The adapter's own work, with a stand-in for Cloudflare's service: `echo` returns the file
// unchanged (the service may do that, metadata included), `failing` rejects with a given code.

const local = new JsquashImageProcessor(nodeJsquashWasm(process.cwd()));
const W = 320;
const H = 240;
let jpeg: Uint8Array;
let webp: Uint8Array;

type Format = Parameters<ReturnType<ImagesBinding["input"]>["output"]>[0]["format"];

const bufferOf = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;

function binding(output: (bytes: Uint8Array, format: Format) => Promise<Uint8Array>): ImagesBinding {
  return {
    input(stream) {
      const transformer: ReturnType<ImagesBinding["input"]> = {
        transform: () => transformer,
        output: async ({ format }) => {
          const bytes = await output(new Uint8Array(await new Response(stream as ReadableStream<Uint8Array<ArrayBuffer>>).arrayBuffer()), format);
          return { image: () => new Blob([bytes as Uint8Array<ArrayBuffer>]).stream() };
        },
      };
      return transformer;
    },
  };
}
const echo = new CloudflareImagesProcessor(() => binding(async (bytes) => bytes));
const failing = (code: number) => new CloudflareImagesProcessor(() => binding(async () => { throw Object.assign(new Error("images"), { code }); }));

beforeAll(async () => {
  const data = new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 4 === 3 ? 255 : i % 251));
  const png = await encodePng({ data, width: W, height: H });
  jpeg = (await local.reencode(png, { format: "jpeg" })).bytes;
  webp = (await local.reencode(png, { format: "webp" })).bytes;
});

describe("CloudflareImagesProcessor", () => {
  it("removes EXIF and GPS even when the service returns the photo unchanged", async () => {
    const photo = withExif(jpeg, 1);
    expect(await exifr.gps(photo)).toBeDefined();
    const trailing = new Uint8Array(photo.length * 2);
    trailing.set(photo);
    trailing.set(photo, photo.length); // a second picture after the first, as some phones write

    const { bytes, info } = await echo.reencode(trailing, { format: "jpeg" });

    expect(info).toEqual({ format: "jpeg", width: W, height: H });
    expect(Buffer.from(bytes).equals(Buffer.from(jpeg))).toBe(true);
  });

  it("removes EXIF and XMP chunks from WebP and keeps the picture", () => {
    const chunk = (id: string, body: Uint8Array) => Buffer.concat([Buffer.from(id), Buffer.from(Uint32Array.of(body.length).buffer), body, Buffer.alloc(body.length % 2)]);
    const vp8x = (flags: number) => chunk("VP8X", Uint8Array.of(flags, 0, 0, 0, W - 1 & 255, W - 1 >> 8, 0, H - 1, 0, 0));
    const riff = (...chunks: Uint8Array[]) => {
      const body = Buffer.concat([Buffer.from("WEBP"), ...chunks]);
      return Buffer.concat([Buffer.from("RIFF"), Buffer.from(Uint32Array.of(body.length).buffer), body]);
    };
    const picture = webp.subarray(12);
    const dirty = riff(vp8x(0x0c), picture, chunk("EXIF", Uint8Array.of(1, 2, 3)), chunk("XMP ", Uint8Array.of(4, 5)));
    expect(Buffer.from(stripWebpMetadata(new Uint8Array(dirty))).equals(riff(vp8x(0), picture))).toBe(true);
  });

  it("blames the file for image errors and the service for everything else", async () => {
    const verify = (code: number) => new ImageFileVerifier(failing(code)).verify(jpeg, { kind: "image", format: "jpeg" }, PURPOSE_RULES.photo);
    await expect(verify(9412)).rejects.toMatchObject({ reason: "unreadable" });
    await expect(verify(9422)).rejects.toThrow(InternalError); // monthly allowance used up
    await expect(new CloudflareImagesProcessor(() => undefined).reencode(jpeg, { format: "jpeg" })).rejects.toThrow(InternalError);
  });

  it("draws the proof watermark over the pixels the service returns", async () => {
    const images = new CloudflareImagesProcessor(() => binding(async (bytes, format) =>
      format === "rgba" ? new Uint8Array((await decodeWebp(bufferOf(bytes))).data) : (await local.reencode(bytes, { format: "webp" })).bytes));
    const { bytes, info } = await images.watermark(jpeg, PROOF_WATERMARK, { maxDimension: 1600 });
    expect(info).toEqual({ format: "webp", width: W, height: H });

    const before = await decodeWebp(bufferOf((await local.reencode(jpeg, { format: "webp" })).bytes));
    const after = await decodeWebp(bufferOf(bytes));
    const changed = after.data.filter((value, i) => Math.abs(value - (before.data[i] ?? 0)) > 40).length;
    expect(changed / after.data.length).toBeGreaterThan(0.02);
  });
});
