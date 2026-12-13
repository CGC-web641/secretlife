import "server-only";
import decodeJpeg, { init as initJpegDecode } from "@jsquash/jpeg/decode.js";
import encodeJpeg, { init as initJpegEncode } from "@jsquash/jpeg/encode.js";
import decodePng, { init as initPngDecode } from "@jsquash/png/decode.js";
import resize, { initResize } from "@jsquash/resize";
import decodeWebp, { init as initWebpDecode } from "@jsquash/webp/decode.js";
import encodeWebp, { init as initWebpEncode } from "@jsquash/webp/encode.js";
import { InternalError } from "@/server/lib/errors";
import { jpegDimensions, jpegOrientation, pngDimensions, webpDimensions, type Dimensions } from "./header";
import { applyOrientation, type Pixels } from "./orientation";
import { drawWatermark } from "./watermark";
import { sniffImageFormat, type ImageFormat, type ImageInfo, type ImageProcessor, type OutputFormat, type ReencodeOptions } from "./types";

/** Compiled WebAssembly for each codec. How they are loaded depends on the platform (Node, Workers). */
export interface JsquashWasm {
  readonly jpegDecode: WebAssembly.Module;
  readonly jpegEncode: WebAssembly.Module;
  readonly pngDecode: WebAssembly.Module;
  readonly webpDecode: WebAssembly.Module;
  /** The SIMD build: every runtime we target (Node 20+, workerd) supports WebAssembly SIMD. */
  readonly webpEncode: WebAssembly.Module;
  readonly resize: WebAssembly.Module;
}

export type JsquashWasmLoader = () => Promise<JsquashWasm>;

const DIMENSIONS: Record<Exclude<ImageFormat, "heic">, (bytes: Uint8Array) => Dimensions | null> = {
  jpeg: jpegDimensions,
  png: pngDimensions,
  webp: webpDimensions,
};

const DEFAULT_QUALITY = 90;
/** Previews are for checking the layout on a phone, not for printing. */
const PREVIEW_QUALITY = 80;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * WebAssembly codecs (Squoosh's MozJPEG, libwebp, oxipng's PNG decoder and its resizer, via
 * @jsquash): decodes JPEG, PNG and WebP, applies the EXIF orientation, resizes and re-encodes.
 * Writing new pixels drops every metadata block (EXIF, GPS, XMP, ICC). HEIC is recognised but not
 * decoded (ADR 0012): the browser converts it where it can, the uploads service refuses the rest.
 */
export class JsquashImageProcessor implements ImageProcessor {
  private ready: Promise<void> | undefined;

  constructor(private readonly loadWasm: JsquashWasmLoader) {}

  async inspect(bytes: Uint8Array): Promise<ImageInfo | null> {
    const format = sniffImageFormat(bytes);
    if (!format || format === "heic") return null;
    const size = DIMENSIONS[format](bytes);
    if (!size || size.width <= 0 || size.height <= 0) return null;
    // Orientations 5–8 store the image on its side: report the upright size.
    const swap = format === "jpeg" && jpegOrientation(bytes) >= 5;
    return { format, width: swap ? size.height : size.width, height: swap ? size.width : size.height };
  }

  decodes(format: ImageFormat): boolean {
    return format !== "heic";
  }

  async reencode(bytes: Uint8Array, options: ReencodeOptions): Promise<{ readonly bytes: Uint8Array; readonly info: ImageInfo }> {
    await this.init();
    const upright = await this.decode(bytes);
    const sized = await this.fit(upright, options.maxDimension);
    const out = await this.encode(sized, options.format, options.quality ?? DEFAULT_QUALITY);
    return { bytes: out, info: { format: options.format, width: sized.width, height: sized.height } };
  }

  async watermark(bytes: Uint8Array, text: string, options: { readonly maxDimension: number }): Promise<{ readonly bytes: Uint8Array; readonly info: ImageInfo }> {
    await this.init();
    const sized = await this.fit(await this.decode(bytes), options.maxDimension);
    const marked = drawWatermark(sized, text);
    const out = await this.encode(marked, "webp", PREVIEW_QUALITY);
    return { bytes: out, info: { format: "webp", width: marked.width, height: marked.height } };
  }

  private init(): Promise<void> {
    this.ready ??= this.loadWasm().then(async (wasm) => {
      await Promise.all([
        initJpegDecode(wasm.jpegDecode), initJpegEncode(wasm.jpegEncode), initPngDecode(wasm.pngDecode),
        initWebpDecode(wasm.webpDecode), initWebpEncode(wasm.webpEncode), initResize(wasm.resize),
      ]);
    });
    return this.ready;
  }

  private async decode(bytes: Uint8Array): Promise<Pixels> {
    const format = sniffImageFormat(bytes);
    const buffer = toArrayBuffer(bytes);
    if (format === "jpeg") return applyOrientation(await decodeJpeg(buffer), jpegOrientation(bytes));
    if (format === "png") return decodePng(buffer);
    if (format === "webp") return decodeWebp(buffer);
    throw new InternalError("reencode called with an image format this processor can't decode");
  }

  /** Shrinks so the longest side is at most `max`, keeping the aspect ratio; never enlarges. */
  private async fit(image: Pixels, max: number | undefined): Promise<Pixels> {
    const longest = Math.max(image.width, image.height);
    if (max === undefined || longest <= max) return image;
    const scale = max / longest;
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    return resize(image as ImageData, { width, height, method: "lanczos3", fitMethod: "stretch", premultiply: true, linearRGB: true });
  }

  private async encode(image: Pixels, format: OutputFormat, quality: number): Promise<Uint8Array> {
    const data = image as ImageData;
    const buffer = format === "jpeg" ? await encodeJpeg(data, { quality }) : await encodeWebp(data, { quality });
    return new Uint8Array(buffer);
  }
}
