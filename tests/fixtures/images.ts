// Test files for the uploads module: real headers built in code, so no binary fixtures are checked in.

const u16le = (v: number): number[] => [v & 255, (v >> 8) & 255];
const u32le = (v: number): number[] => [...u16le(v & 0xffff), ...u16le(v >>> 16)];

/**
 * An APP1 EXIF segment (little-endian TIFF) with an orientation tag and a GPS block
 * (6° 55' 12.34" N, 79° 51' 34.56" E: Colombo).
 */
export function exifSegment(orientation: number): Uint8Array {
  const tiff = [
    0x49, 0x49, ...u16le(42), ...u32le(8),
    // IFD0 at 8: Orientation, GPS pointer (→ 38)
    ...u16le(2),
    ...u16le(0x0112), ...u16le(3), ...u32le(1), ...u16le(orientation), ...u16le(0),
    ...u16le(0x8825), ...u16le(4), ...u32le(1), ...u32le(38),
    ...u32le(0),
    // GPS IFD at 38: LatRef, Lat (→ 92), LonRef, Lon (→ 116)
    ...u16le(4),
    ...u16le(1), ...u16le(2), ...u32le(2), 78, 0, 0, 0,
    ...u16le(2), ...u16le(5), ...u32le(3), ...u32le(92),
    ...u16le(3), ...u16le(2), ...u32le(2), 69, 0, 0, 0,
    ...u16le(4), ...u16le(5), ...u32le(3), ...u32le(116),
    ...u32le(0),
    ...[6, 1, 55, 1, 1234, 100].flatMap(u32le),
    ...[79, 1, 51, 1, 3456, 100].flatMap(u32le),
  ];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]; // "Exif\0\0"
  const length = body.length + 2;
  return Uint8Array.from([0xff, 0xe1, length >> 8, length & 255, ...body]);
}

/** Inserts an EXIF segment right after the JPEG start-of-image marker. */
export function withExif(jpeg: Uint8Array, orientation: number): Uint8Array {
  const exif = exifSegment(orientation);
  const out = new Uint8Array(jpeg.length + exif.length);
  out.set(jpeg.subarray(0, 2));
  out.set(exif, 2);
  out.set(jpeg.subarray(2), 2 + exif.length);
  return out;
}

/** The first bytes of each kind of file the upload verifier recognises (padded to `size`). */
export function fileStart(kind: "jpeg" | "png" | "webp" | "heic" | "pdf" | "text", size = 4096): Uint8Array {
  const heads: Record<typeof kind, number[]> = {
    jpeg: [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46],
    png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    webp: [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
    heic: [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63],
    pdf: [...new TextEncoder().encode("%PDF-1.7\n")],
    text: [...new TextEncoder().encode("hello, this is not a photo")],
  };
  const out = new Uint8Array(size).fill(0x20);
  out.set(heads[kind]);
  return out;
}
