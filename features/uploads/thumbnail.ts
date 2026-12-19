/** Long edge of the preview kept with a saved cart: enough for an upload slot, a few KB each. */
const THUMB_EDGE = 200;

/**
 * A small JPEG copy of a photo as a `data:` URL, so a saved cart can show which photo is where.
 * Null when the browser can't draw the file. Drawing it again also leaves out EXIF and GPS data.
 */
export async function makeThumbnail(file: File): Promise<string | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, THUMB_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const url = canvas.toDataURL("image/jpeg", 0.7);
    return url.startsWith("data:image/jpeg") ? url : null;
  } catch {
    return null;
  }
}
