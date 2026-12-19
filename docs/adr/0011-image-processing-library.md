# ADR 0011: Image processing with @jsquash (WebAssembly)

**Status:** accepted; decision 3 superseded by ADR 0025 (deployed Workers use Cloudflare Images) · **Date:** 2026-12-12

## Context
Prompt 06 needs to verify uploaded images on the server and re-encode them:
- read the real size
- apply the EXIF orientation
- strip EXIF and GPS
- shrink to 8000 px (photos) or 2000 px (catalogue images)
- write a 400 px WebP thumbnail

The production runtime is Cloudflare Workers (OpenNext). Workers can't run native addons such as `sharp` or libvips. Cloudflare Images would work, but it's a paid external service and another processor of customer photos (children often appear in them). So the code must run inside the Worker.

## Decision
1. **@jsquash** (`@jsquash/jpeg`, `/png`, `/webp`, `/resize`): the Squoosh codecs (MozJPEG, libwebp, the png crate) compiled to WebAssembly. They run unchanged in Node (tests, `next dev`) and in Workers. The owner approved the dependencies.
2. **The port stays small.** `ImageProcessor` (`server/adapters/image/types.ts`) has three methods: `inspect`, `decodes(format)` and `reencode(bytes, options)`. `JsquashImageProcessor` implements it. `FakeImageProcessor` stands in for unit and integration tests. A different library (or Cloudflare Images later) is one new class plus one line in `server/container.ts`.
3. **The WebAssembly loading is injected.** The processor takes a `loadWasm()` function. `nodeJsquashWasm(root)` reads the `.wasm` files from `node_modules/@jsquash` (tests, `next dev`). **TODO(deploy):** the Workers build needs a loader that imports the `.wasm` files as modules (Wrangler's `CompiledWasm` rule). Until it exists, deployed environments use `notBuiltYet` for the image port, so completing an image upload fails safely with a 500. Nothing is stored unverified.
4. **Sizes come from headers first.** `inspect` reads only the JPEG, PNG and WebP headers (`header.ts`). Images under 200 px or over 12,000 px a side are refused before any pixels are decoded. This keeps a "decompression bomb" from exhausting memory.
5. **Orientation is applied by us.** MozJPEG's decoder ignores EXIF orientation (we checked), so `applyOrientation` rotates or flips the pixels for orientations 2–8 before resizing. Re-encoding drops every metadata block. The JPEG keeps only a JFIF header, as the `exif.int.test.ts` test checks with `exifr`.
6. **HEIC isn't decoded on the server.** No maintained WebAssembly HEIC decoder fits a Worker (licensing, about 2 MB, memory). `decodes("heic")` is false: the upload is rejected with a message telling iPhone users how to switch to JPEG. Before uploading, the browser converts HEIC to JPEG where it can decode it (Safari: `createImageBitmap` and a canvas in `features/uploads/prepare.ts`). It also shrinks photos over 8000 px or 25 MB.
7. **PDFs (bank slips, proofs) are checked by magic bytes and size only.** They are never parsed or rendered on the server. The prompt's 1–5 page check would need a PDF parser in the Worker, so it's left out.

## Consequences
- **Memory:** a 12,000 × 12,000 photo decodes to 576 MB of RGBA, which is beyond a Worker's 128 MB. In practice phone photos are at most about 50 MP (200 MB decoded), so very large images need the browser-side shrink first. **TODO(deploy):** measure on Workers. If large photos fail, lower `DIMENSION_LIMITS.max` or move verification to a queue consumer with more memory.
- **CPU:** re-encoding a 12 MP photo takes about 1–2 s of CPU. That fits the Workers paid plan (30 s by default), not the free plan's 10 ms.
- **Bundle:** the codecs add roughly 1.3 MB of WebAssembly, loaded only when an upload completes.
- The real codecs run in the `exif.int.test.ts` integration tests. Every other test uses the fake.
