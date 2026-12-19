import "server-only";
import type { ImageFormat, ImageProcessor } from "@/server/adapters/image/types";
import { InternalError } from "@/server/lib/errors";
import { DIMENSION_LIMITS, THUMBNAIL, type PurposeRule } from "./domain/purpose-rules";
import { MIME, type FileKind } from "./domain/file-kind";
import { UploadRejection } from "./domain/rejection";

/** A file that passed verification, ready to store. */
export interface VerifiedFile {
  readonly body: Uint8Array;
  readonly mime: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly thumbnail: Uint8Array | null;
}

/** One verifier per kind of file (open/closed: a new kind is a new class). */
export interface FileVerifier {
  readonly kind: FileKind["kind"];
  verify(bytes: Uint8Array, file: FileKind, rule: PurposeRule): Promise<VerifiedFile>;
}

/** Images: size limits, then re-encode (orientation applied, metadata stripped) and a thumbnail. */
export class ImageFileVerifier implements FileVerifier {
  readonly kind = "image" as const;

  constructor(private readonly images: ImageProcessor) {}

  async verify(bytes: Uint8Array, file: FileKind, rule: PurposeRule): Promise<VerifiedFile> {
    const format: ImageFormat = file.kind === "image" ? file.format : "jpeg";
    if (!this.images.decodes(format)) throw new UploadRejection("undecodable");
    const info = await this.images.inspect(bytes);
    if (!info) throw new UploadRejection("unreadable");
    const shortest = Math.min(info.width, info.height);
    if (shortest < DIMENSION_LIMITS.min) throw new UploadRejection("too_small");
    if (Math.max(info.width, info.height) > DIMENSION_LIMITS.max) throw new UploadRejection("too_large");
    try {
      const clean = await this.images.reencode(bytes, rule.image);
      const thumb = await this.images.reencode(clean.bytes, THUMBNAIL);
      return { body: clean.bytes, mime: MIME[clean.info.format], width: clean.info.width, height: clean.info.height, thumbnail: thumb.bytes };
    } catch (error) {
      // The image service failed, not the file: keep the upload so it can be tried again.
      if (error instanceof InternalError) throw error;
      // A corrupt file fails inside the codec; the customer only needs to try another one.
      throw new UploadRejection("unreadable");
    }
  }
}

/**
 * PDFs (slips, proofs): magic bytes and size only. Never rendered or parsed on the server; the
 * 1–5 page check from the prompt would need a PDF parser, so it is left out (ADR 0012).
 */
export class PdfFileVerifier implements FileVerifier {
  readonly kind = "pdf" as const;

  async verify(bytes: Uint8Array): Promise<VerifiedFile> {
    return { body: bytes, mime: MIME.pdf, width: null, height: null, thumbnail: null };
  }
}
