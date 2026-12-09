import "server-only";
import { sniffImageFormat, type ImageInfo, type ImageProcessor } from "@/server/adapters/image/types";

/**
 * Test and local-dev image processor. Detects the real format from magic bytes but reports
 * fixed dimensions and returns the bytes unchanged instead of re-encoding.
 * The production WebAssembly implementation is added by the uploads module (needs a new
 * dependency, e.g. @cf-wasm/photon; ask first).
 */
export class FakeImageProcessor implements ImageProcessor {
  readonly reencoded: ImageInfo[] = [];

  constructor(private readonly dimensions: { readonly width: number; readonly height: number } = { width: 2400, height: 3000 }) {}

  async inspect(bytes: Uint8Array): Promise<ImageInfo | null> {
    const format = sniffImageFormat(bytes);
    return format ? { format, ...this.dimensions } : null;
  }

  async reencode(
    bytes: Uint8Array,
    options: { readonly format: "jpeg" | "webp"; readonly maxDimension?: number },
  ): Promise<{ readonly bytes: Uint8Array; readonly info: ImageInfo }> {
    const max = options.maxDimension ?? Number.POSITIVE_INFINITY;
    const scale = Math.min(1, max / Math.max(this.dimensions.width, this.dimensions.height));
    const info: ImageInfo = {
      format: options.format,
      width: Math.round(this.dimensions.width * scale),
      height: Math.round(this.dimensions.height * scale),
    };
    this.reencoded.push(info);
    return { bytes: Uint8Array.from(bytes), info };
  }
}
