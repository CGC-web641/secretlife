import "server-only";

// MD5 (RFC 1321) in plain TypeScript, for PayHere's checkout hash and notify signature only.
// Web Crypto has no MD5, and a WASM build would need a Workers loader (ADR 0014). MD5 is broken
// as a general hash; PayHere's scheme is what it is, and the merchant secret is what protects it.

/** Per-round left-rotate amounts. */
const SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
] as const;

/** K[i] = floor(abs(sin(i + 1)) * 2^32). */
const K: readonly number[] = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x1_0000_0000) >>> 0);

const encoder = new TextEncoder();

/** The message padded to a multiple of 64 bytes, with its bit length appended (little-endian). */
function pad(message: Uint8Array): DataView {
  const length = (((message.length + 8) >>> 6) + 1) << 6;
  const bytes = new Uint8Array(length);
  bytes.set(message);
  bytes[message.length] = 0x80;
  const view = new DataView(bytes.buffer);
  const bits = message.length * 8;
  view.setUint32(length - 8, bits >>> 0, true);
  view.setUint32(length - 4, Math.floor(bits / 0x1_0000_0000), true);
  return view;
}

/** The round function and word index for step `i`. */
function mix(i: number, b: number, c: number, d: number): { readonly f: number; readonly g: number } {
  if (i < 16) return { f: (b & c) | (~b & d), g: i };
  if (i < 32) return { f: (d & b) | (~d & c), g: (5 * i + 1) % 16 };
  if (i < 48) return { f: b ^ c ^ d, g: (3 * i + 5) % 16 };
  return { f: c ^ (b | ~d), g: (7 * i) % 16 };
}

function rotl(x: number, n: number): number {
  return (x << n) | (x >>> (32 - n));
}

/** `list[i]`, for indexes known to be in range (keeps `noUncheckedIndexedAccess` honest without `!`). */
function at(list: ArrayLike<number>, i: number): number {
  return list[i] ?? 0;
}

/** Processes one 64-byte block, updating `state` in place. */
function block(view: DataView, offset: number, state: Uint32Array): void {
  let [a, b, c, d] = [at(state, 0), at(state, 1), at(state, 2), at(state, 3)];
  for (let i = 0; i < 64; i++) {
    const { f, g } = mix(i, b, c, d);
    const sum = (a + f + at(K, i) + view.getUint32(offset + g * 4, true)) | 0;
    [a, d, c] = [d, c, b];
    b = (b + rotl(sum, at(SHIFTS, i))) | 0;
  }
  for (const [i, value] of [a, b, c, d].entries()) state[i] = at(state, i) + value;
}

/** Lowercase hex MD5 of the UTF-8 bytes of `text`. */
export function md5Hex(text: string): string {
  const view = pad(encoder.encode(text));
  const state = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]);
  for (let offset = 0; offset < view.byteLength; offset += 64) block(view, offset, state);
  let hex = "";
  // Each word is written little-endian, whatever the platform's byte order.
  for (const word of state) {
    for (let shift = 0; shift < 32; shift += 8) hex += ((word >>> shift) & 0xff).toString(16).padStart(2, "0");
  }
  return hex;
}
