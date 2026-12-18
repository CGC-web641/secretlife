import "server-only";
import { sniffImageFormat, type ImageFormat } from "@/server/adapters/image/types";

export type FileKind = { readonly kind: "image"; readonly format: ImageFormat } | { readonly kind: "pdf" };

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/** What the bytes really are (magic numbers only), or null for anything we don't accept. */
export function sniffFile(head: Uint8Array): FileKind | null {
  if (PDF_MAGIC.every((byte, i) => head[i] === byte)) return { kind: "pdf" };
  const format = sniffImageFormat(head);
  return format ? { kind: "image", format } : null;
}

const DECLARED: Readonly<Record<string, string>> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heic",
  "application/pdf": "pdf",
};

/** The declared content type must describe the same kind of file the bytes are. */
export function matchesDeclared(file: FileKind, declaredType: string): boolean {
  const expected = DECLARED[declaredType];
  return expected === (file.kind === "pdf" ? "pdf" : file.format);
}

export const MIME: Readonly<Record<ImageFormat | "pdf", string>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  pdf: "application/pdf",
};
