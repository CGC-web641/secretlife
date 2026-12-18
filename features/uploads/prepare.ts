/** Photos larger than this on the long edge are shrunk in the browser before upload. */
export const MAX_EDGE = 8000;
/** And files over this size: just under the server's 20 MB, which is also Cloudflare Images' input limit. */
export const MAX_BYTES = 19_000_000;
const JPEG_QUALITY = 0.92;

const isHeic = (file: File): boolean => /^image\/hei[cf]$/.test(file.type) || /\.hei[cf]$/i.test(file.name);

/** Browser APIs this needs; missing in old browsers and in tests, where the file is sent as is. */
interface Canvas2d {
  readonly decode: (file: File) => Promise<ImageBitmap>;
  readonly encode: (bitmap: ImageBitmap, width: number, height: number) => Promise<Blob | null>;
}

function browserCanvas(): Canvas2d | null {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  return {
    // "from-image" applies the EXIF orientation, so the shrunk copy is upright.
    decode: (file) => createImageBitmap(file, { imageOrientation: "from-image" }),
    encode: (bitmap, width, height) =>
      new Promise((resolve) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) return resolve(null);
        context.drawImage(bitmap, 0, 0, width, height);
        canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY);
      }),
  };
}

const jpegName = (name: string): string => `${name.replace(/\.[^.]+$/, "") || "photo"}.jpg`;

/**
 * Gets a photo ready to upload: HEIC becomes JPEG where the browser can decode it (Safari), and
 * photos over 8000 px or 19 MB are shrunk to 8000 px. Anything it can't decode is sent as is,
 * and the server explains what's wrong.
 */
export async function prepareForUpload(file: File, canvas: Canvas2d | null = browserCanvas()): Promise<File> {
  if (!canvas || !file.type.startsWith("image/") && !isHeic(file)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await canvas.decode(file);
  } catch {
    return file;
  }
  try {
    const longEdge = Math.max(bitmap.width, bitmap.height);
    if (!isHeic(file) && longEdge <= MAX_EDGE && file.size <= MAX_BYTES) return file;
    const scale = Math.min(1, MAX_EDGE / longEdge);
    const blob = await canvas.encode(bitmap, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    return blob ? new File([blob], jpegName(file.name), { type: "image/jpeg" }) : file;
  } finally {
    bitmap.close();
  }
}
