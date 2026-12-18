import "server-only";
import { sniffImageFormat, type ImageFormat, type ImageInfo, type ImageProcessor, type ReencodeOptions } from "@/server/adapters/image/types";

/**
 * Test image processor. Detects the real format from magic bytes but reports the dimensions it
 * is given, decodes every format (HEIC included), and returns the bytes unchanged instead of
 * re-encoding. Records each `reencode` call so tests can check the options.
 */
export class FakeImageProcessor implements ImageProcessor {
  readonly reencoded: ImageInfo[] = [];
  readonly calls: ReencodeOptions[] = [];
  /** Formats `decodes` refuses (to test platforms without a HEIC decoder). */
  readonly undecodable = new Set<ImageFormat>();

  constructor(public dimensions: { readonly width: number; readonly height: number } = { width: 2400, height: 3000 }) {}

  async inspect(bytes: Uint8Array): Promise<ImageInfo | null> {
    const format = sniffImageFormat(bytes);
    return format ? { format, ...this.dimensions } : null;
  }

  decodes(format: ImageFormat): boolean {
    return !this.undecodable.has(format);
  }

  /** Watermark calls: the text and options. */
  readonly watermarks: { readonly text: string; readonly maxDimension: number }[] = [];

  /** Appends the text to the bytes, so the "preview" always differs from the original. */
  async watermark(bytes: Uint8Array, text: string, options: { readonly maxDimension: number }): Promise<{ readonly bytes: Uint8Array; readonly info: ImageInfo }> {
    this.watermarks.push({ text, maxDimension: options.maxDimension });
    const { info } = await this.reencode(bytes, { format: "webp", maxDimension: options.maxDimension });
    const mark = new TextEncoder().encode(`|watermark:${text}`);
    const out = new Uint8Array(bytes.length + mark.length);
    out.set(bytes);
    out.set(mark, bytes.length);
    return { bytes: out, info };
  }

  async reencode(bytes: Uint8Array, options: ReencodeOptions): Promise<{ readonly bytes: Uint8Array; readonly info: ImageInfo }> {
    const max = options.maxDimension ?? Number.POSITIVE_INFINITY;
    const scale = Math.min(1, max / Math.max(this.dimensions.width, this.dimensions.height));
    const info: ImageInfo = {
      format: options.format,
      width: Math.round(this.dimensions.width * scale),
      height: Math.round(this.dimensions.height * scale),
    };
    this.calls.push(options);
    this.reencoded.push(info);
    return { bytes: Uint8Array.from(bytes), info };
  }
}
