import "server-only";
import { InternalError } from "@/server/lib/errors";
import { readImageInfo } from "./inspect";
import { encodePng } from "./png-encode";
import { stripJpegMetadata, stripWebpMetadata } from "./strip-metadata";
import type { ImageFormat, ImageInfo, ImageProcessor, OutputFormat, ReencodeOptions } from "./types";
import { drawWatermark } from "./watermark";

/** The part of Cloudflare's Images binding this adapter uses. */
export interface ImagesBinding {
  input(stream: ReadableStream<Uint8Array>): ImagesTransformer;
}
interface ImagesTransformer {
  transform(options: { readonly width: number; readonly height: number; readonly fit: "scale-down" }): ImagesTransformer;
  output(options: { readonly format: "image/jpeg" | "image/webp" | "image/png" | "rgba"; readonly quality?: number; readonly anim?: boolean }): Promise<{ image(): ReadableStream<Uint8Array> }>;
}

/** Binding name in wrangler.jsonc. Not "IMAGES": OpenNext would use that for every next/image request and spend the monthly allowance. */
export const IMAGES_BINDING = "IMAGE_PROCESSOR";

type Encoded = { readonly bytes: Uint8Array; readonly info: ImageInfo };

const DEFAULT_QUALITY = 90;
/** Previews are for checking the layout on a phone, not for printing. */
const PREVIEW_QUALITY = 80;
const STRIP: Readonly<Record<OutputFormat, (bytes: Uint8Array) => Uint8Array>> = { jpeg: stripJpegMetadata, webp: stripWebpMetadata };

/** Cloudflare error codes that mean "this file is the problem": too large, not an image, over 100 MP, bad format. */
const BAD_IMAGE_CODES = new Set([9402, 9412, 9413, 9520, 9523]);

const streamOf = (bytes: Uint8Array): ReadableStream<Uint8Array> => new Blob([bytes as Uint8Array<ArrayBuffer>]).stream();
const codeOf = (error: unknown): unknown => (typeof error === "object" && error !== null && "code" in error ? error.code : undefined);

function isImagesBinding(value: unknown): value is ImagesBinding {
  return typeof value === "object" && value !== null && "input" in value;
}

/**
 * Image processing on Cloudflare Images (ADR 0025): decoding and encoding happen outside the
 * Worker, whose 128 MB can't hold a decoded phone photo. The service applies the EXIF orientation;
 * metadata is stripped here, because it can keep copyright tags or return a file unchanged.
 */
export class CloudflareImagesProcessor implements ImageProcessor {
  constructor(private readonly binding: (name: string) => unknown) {}

  async inspect(bytes: Uint8Array): Promise<ImageInfo | null> {
    return readImageInfo(bytes);
  }

  decodes(format: ImageFormat): boolean {
    return format !== "heic";
  }

  async reencode(bytes: Uint8Array, options: ReencodeOptions): Promise<Encoded> {
    const out = await this.run(bytes, options.maxDimension, { format: `image/${options.format}`, quality: options.quality ?? DEFAULT_QUALITY, anim: false });
    const clean = STRIP[options.format](out);
    const info = readImageInfo(clean);
    if (info?.format !== options.format) throw new InternalError("Cloudflare Images returned an unexpected file");
    return { bytes: clean, info };
  }

  async watermark(bytes: Uint8Array, text: string, options: { readonly maxDimension: number }): Promise<Encoded> {
    const small = await this.reencode(bytes, { format: "webp", quality: DEFAULT_QUALITY, maxDimension: options.maxDimension });
    const { width, height } = small.info;
    const data = new Uint8ClampedArray(await this.run(small.bytes, undefined, { format: "rgba" }));
    if (data.length !== width * height * 4) throw new InternalError("Cloudflare Images returned unexpected pixels");
    const marked = await encodePng(drawWatermark({ data, width, height }, text));
    return this.reencode(marked, { format: "webp", quality: PREVIEW_QUALITY });
  }

  private async run(bytes: Uint8Array, max: number | undefined, output: Parameters<ImagesTransformer["output"]>[0]): Promise<Uint8Array> {
    const images = this.binding(IMAGES_BINDING);
    if (!isImagesBinding(images)) throw new InternalError(`The ${IMAGES_BINDING} binding is missing`);
    try {
      const source = images.input(streamOf(bytes));
      const sized = max === undefined ? source : source.transform({ width: max, height: max, fit: "scale-down" });
      const result = await sized.output(output);
      return new Uint8Array(await new Response(result.image() as ReadableStream<Uint8Array<ArrayBuffer>>).arrayBuffer());
    } catch (error) {
      const code = codeOf(error);
      if (typeof code === "number" && BAD_IMAGE_CODES.has(code)) throw error;
      // The monthly allowance (9422), an outage or a timeout: not the customer's fault.
      throw new InternalError(`Cloudflare Images failed (code ${String(code ?? "none")})`);
    }
  }
}
