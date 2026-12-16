import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createPublicContainer } from "@/server/container";

// Assets for the Open Graph images (prompt 14): Montserrat from local files and the product photo.
// Both degrade instead of failing: a share image without the photo, or in next/og's built-in font,
// beats a broken link preview. See ADR 0021 for the Workers caveats.

export interface OgFont {
  readonly name: string;
  readonly data: ArrayBuffer;
  readonly weight: 400 | 700;
  readonly style: "normal";
}

const FONT_FILES = [
  { file: "Montserrat-400.woff", weight: 400 },
  { file: "Montserrat-700.woff", weight: 700 },
] as const;

/** Montserrat 400 and 700 (WOFF: next/og can't read WOFF2). Empty when the files can't be read. */
export async function loadOgFonts(root: string = process.cwd()): Promise<OgFont[]> {
  try {
    return await Promise.all(
      FONT_FILES.map(async ({ file, weight }): Promise<OgFont> => {
        const bytes = await readFile(join(root, "assets", "og-fonts", file));
        const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        return { name: "Montserrat", data, weight, style: "normal" };
      }),
    );
  } catch {
    return [];
  }
}

const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const PHOTO_TIMEOUT_MS = 4000;

export interface PhotoDeps {
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** Re-encodes to JPEG (next/og can't draw WebP, the catalogue's format). */
  readonly toJpeg: (bytes: Uint8Array) => Promise<Uint8Array>;
}

/**
 * The product photo as a JPEG data URL for the share image, or null. Only absolute https URLs (the
 * public catalogue bucket; the URL comes from our own catalogue, never from the request). Bundled
 * placeholders (relative SVG paths) are skipped.
 */
export async function ogPhotoDataUrl(imageUrl: string | undefined, deps: PhotoDeps): Promise<string | null> {
  if (!imageUrl?.startsWith("https://")) return null;
  try {
    const response = await deps.fetch(imageUrl, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_PHOTO_BYTES) return null;
    const jpeg = await deps.toJpeg(bytes);
    return `data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}`;
  } catch {
    return null;
  }
}

/** The production wiring: global fetch and the shop's image processor (WASM), 630 px on the long side. */
export async function productOgPhoto(imageUrl: string | undefined): Promise<string | null> {
  const container = createPublicContainer();
  try {
    return await ogPhotoDataUrl(imageUrl, {
      fetch: (url, init) => fetch(url, init),
      toJpeg: async (bytes) => (await container.ports.image.reencode(bytes, { format: "jpeg", maxDimension: 630, quality: 82 })).bytes,
    });
  } finally {
    await container.dispose();
  }
}
