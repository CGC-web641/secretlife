import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { JsquashWasm } from "./jsquash";

/** Where each codec's WebAssembly file sits inside node_modules/@jsquash. */
const FILES: Readonly<Record<keyof JsquashWasm, string>> = {
  jpegDecode: "jpeg/codec/dec/mozjpeg_dec.wasm",
  jpegEncode: "jpeg/codec/enc/mozjpeg_enc.wasm",
  pngDecode: "png/codec/pkg/squoosh_png_bg.wasm",
  webpDecode: "webp/codec/dec/webp_dec.wasm",
  webpEncode: "webp/codec/enc/webp_enc_simd.wasm",
  resize: "resize/lib/resize/pkg/squoosh_resize_bg.wasm",
};

/**
 * Loads the codecs from disk for Node (tests and `next dev`). Deployed Workers can't read
 * node_modules at runtime; they need a loader that imports the .wasm files as modules
 * (TODO(deploy), ADR 0012).
 */
export function nodeJsquashWasm(root: string): () => Promise<JsquashWasm> {
  return async () => {
    const entries = await Promise.all(
      Object.entries(FILES).map(async ([name, file]) => [name, await WebAssembly.compile(await readFile(join(root, "node_modules", "@jsquash", file)))] as const),
    );
    return Object.fromEntries(entries) as unknown as JsquashWasm;
  };
}
