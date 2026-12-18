import "server-only";

// Removes metadata blocks (EXIF with GPS, XMP, IPTC, C2PA, comments) from an encoded file without
// touching its pixels. Colour profiles stay: they aren't personal and the colours depend on them.

const ascii = (b: Uint8Array, at: number, length: number): string => String.fromCharCode(...b.subarray(at, at + length));

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Kept: JFIF (APP0), an ICC profile (APP2), Adobe's colour transform (APP14) and all picture data. */
function keepsSegment(b: Uint8Array, at: number, marker: number): boolean {
  if (marker === 0xfe) return false;
  if (marker < 0xe0 || marker > 0xef) return true;
  if (marker === 0xe2) return ascii(b, at + 4, 11) === "ICC_PROFILE";
  return marker === 0xe0 || marker === 0xee;
}

/** Where compressed scan data ends: the next marker that isn't a stuffed byte, restart or padding. */
function endOfScan(b: Uint8Array, from: number): number {
  for (let at = from; at + 1 < b.length; at++) {
    const next = b[at + 1] ?? 0;
    if (b[at] === 0xff && next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return at;
  }
  return b.length;
}

/** Stops at end-of-image, so pictures appended after it (phones do this) are dropped too. */
export function stripJpegMetadata(b: Uint8Array): Uint8Array {
  const parts = [b.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= b.length && b[at] === 0xff && b[at + 1] !== 0xd9) {
    const marker = b[at + 1] ?? 0;
    const segmentEnd = at + 2 + (((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0));
    const end = marker === 0xda ? endOfScan(b, segmentEnd) : segmentEnd;
    if (keepsSegment(b, at, marker)) parts.push(b.subarray(at, end));
    at = end;
  }
  return concat([...parts, Uint8Array.of(0xff, 0xd9)]);
}

const WEBP_METADATA = new Set(["EXIF", "XMP ", "C2PA"]);
/** VP8X header flags announcing EXIF (0x08) and XMP (0x04) chunks. */
const VP8X_METADATA_FLAGS = 0x0c;

export function stripWebpMetadata(b: Uint8Array): Uint8Array {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts = [b.slice(0, 12)];
  let at = 12;
  while (at + 8 <= b.length) {
    const size = view.getUint32(at + 4, true);
    const chunk = b.slice(at, at + 8 + size + (size % 2));
    const id = ascii(b, at, 4);
    if (id === "VP8X") chunk[8] = (chunk[8] ?? 0) & ~VP8X_METADATA_FLAGS;
    if (!WEBP_METADATA.has(id)) parts.push(chunk);
    at += 8 + size + (size % 2);
  }
  const out = concat(parts);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}
