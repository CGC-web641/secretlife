# ADR 0025: Image processing on Cloudflare Images in deployed Workers

**Status:** accepted (owner, 2026-12-19) · Supersedes ADR 0011 decision 3 (the Workers WebAssembly loader).

## Context
ADR 0011 planned to run the @jsquash WebAssembly codecs inside the Worker, and left the loader as a TODO, so every image upload answered 500 in production. A working loader was built and measured on 2026-12-19. The codecs ran in workerd, but their WebAssembly memory reached about 300 MB for a 4 MP photo and 550 MB for a 12 MP one. A Worker has 128 MB.

## Decision
1. **Workers use Cloudflare Images** through a binding (`CloudflareImagesProcessor`). Node (`next dev`, tests) keeps @jsquash. The container chooses by runtime, not `APP_ENV`, so `npm run preview` takes the production path.
2. **We strip metadata ourselves.** The binding has no metadata option: it can keep the EXIF copyright tag and Content Credentials, or return a file unchanged. `strip-metadata.ts` removes EXIF, XMP, IPTC, C2PA and comments, plus anything after the end of a JPEG. Colour profiles stay.
3. **Proof previews** fetch the shrunk pixels, draw the same watermark in the Worker, and encode through Cloudflare Images again.
4. **The binding is named `IMAGE_PROCESSOR`, not `IMAGES`.** OpenNext uses `IMAGES` for `next/image`, which would spend the monthly allowance on page views.
5. **Photos are limited to 20 MB** (was 25), the binding's input limit. The browser shrinks photos over 19 MB first.
6. **A service failure isn't a bad photo.** Errors about the file reject the upload. Anything else (allowance used up, outage) is a 500 that keeps the upload, so it can be retried.
7. **Catalogue images are served from `https://images.secretlife.lk`**, the public bucket's custom domain (`PUBLIC_ASSETS_URL`, and the same host in `next.config.mjs`).

## Consequences
- **Allowance:** 5,000 unique transformations a month are free, then new ones fail (error 9422) without an Images Paid plan ($0.50 per extra 1,000). An upload uses two and a proof preview up to three more.
- **Privacy:** customer photos pass through Cloudflare Images in memory. Cloudflare is already the processor that stores them (`docs/privacy-processors.md`).
- **TODO(deploy):** upload one image proof after the first deploy: the local simulator has no raw-pixel output, so the watermark step is tested against a stand-in only.
- **TODO(deploy):** staging has no public image domain yet, so catalogue uploads there still need `PUBLIC_ASSETS_URL`.
- HEIC stays refused on the server (ADR 0011 decision 6), though Cloudflare Images can decode it: a possible improvement later.
