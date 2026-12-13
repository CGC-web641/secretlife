# ADR 0012: Two buckets: private uploads and public catalogue images

**Status:** accepted · **Date:** 2026-12-12 · Supersedes ADR 0009 decision 3 (the catalogue now reads its images through the uploads module).

## Context
Most uploads are personal data: customer photos, bank slips and design proofs. Those must stay private, behind short signed links for staff (security guide, PDPA). Product and category images are the opposite: they're public, cached hard and shown on every storefront page. Serving them through signed URLs would break caching and SEO. The storage adapter already models two buckets (`private`, `public`).

## Decision
1. **Every upload lands in the private bucket first.** The browser's signed PUT always targets the private bucket. Nothing unverified is ever public.
2. **Verified catalogue images move to the public bucket.** When `completeUpload` verifies a `product_image` or `category_image`, it writes the clean WebP and its thumbnail under the same key in the public bucket, then deletes the private original.
3. **Public URLs come from `PUBLIC_ASSETS_URL`.** It's the custom domain on the public bucket, https only (`StaticPublicAssetUrls`). `MediaAccessService.getPublicUrl` refuses anything that isn't a verified catalogue image. `getDownloadUrl` returns the public URL, unaudited and never expiring, for those, and a 10-minute signed, audited link for everything else.
4. **Only owners upload catalogue images**, through the staff routes (`/api/admin/uploads/*`), which read the staff cookie only. Customers can't name the `catalog` owner. The storefront routes would refuse it anyway, because the purpose rules require an owner role.
5. **The catalogue's image library is the uploads module's.** The catalog module keeps its `CatalogImageSource` port. The uploads module implements it (`forCatalog`), and the container wires it. The uploads module now owns every read of the `uploads` table.
6. **Retention deletes from both buckets.** `purgeDue` deletes the key and the thumbnail key in both buckets (deletes are idempotent). A file is removed whatever stage it reached.

## Consequences
- Customer photos are never copied to the public bucket. A gallery use would need the per-order consent from the compliance rules, and a separate flow.
- `PUBLIC_ASSETS_URL` must be set before the first real catalogue image is uploaded. An unset base with a real key is an `InternalError`, never a broken link (ADR 0009).
- **TODO(client):** confirm the public bucket's custom domain (for example `images.secretlife.lk`) and its cache rules.
