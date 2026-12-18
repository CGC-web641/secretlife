# ADR 0009: Catalogue and store options

**Status:** accepted · **Date:** 2026-12-11

## Context
Prompt 04 replaces the prototype's mock catalogue with the `catalog` and `settings` modules, wires the storefront and the admin catalogue pages to them, and adds cache invalidation and slug redirects. Several details weren't fixed by the prompt, or had to fit the module boundaries (one module never touches another's tables) and the modules that don't exist yet (uploads, pricing, orders).

## Decisions
1. **Two modules.** `settings` owns the option tables (`frame_sizes`, `frame_colours`, `add_ons`) and `store_settings`, through the `StoreOptionsService`. `catalog` owns categories, products, their link tables and `slug_redirects`. Each service takes only the ports it uses; the container wires them lazily (`settings` gets the catalogue's `OptionUsage`, `catalog` gets `StoreOptionsSource`).
2. **Read-only joins across the boundary, writes never.** The storefront read model (`DrizzleCatalogReadRepository`) joins the option tables to build product DTOs in one query, and `DrizzleOptionUsage` reads `product_sizes`/`product_colours` for the settings module. Both only **read** the other module's tables. Going through the other service row by row would cost N+1 queries on every product page. If either module moves to its own store, these two classes are the seam.
3. **Catalogue images are read from `uploads` until the uploads module exists** (prompt 05). `DrizzleCatalogImageSource` accepts only `verified` uploads with purpose `product_image` (or `category_image` for covers). Prompt 05 replaces it with a call to the uploads service.
4. **Listing runs in memory.** `listProducts` loads the active product cards once, then filters, sorts and pages (keyset cursor, base64url) in `domain/product-listing.ts`. The catalogue is tens of products, the result is cached, and the filters (`special`, discount still running, kind) are easier to test as pure code. Revisit past roughly 1,000 active products.
5. **Draft descriptions may be shorter.** Drafts accept up to 2,000 characters with no minimum, so the owner can save work in progress. Publishing (status `active`) enforces 80–2,000, with the other publishing rules: at least 1 image, size and colour, and photo slots for personalised products. Category descriptions are 2–500 characters: they're one-line intros on the collection page, not product copy.
6. **SEO lengths are advice, not rules.** The title over 60 characters and the description outside 70–160 show warnings next to live counters. The hard caps (120 and 320) only stop abuse.
7. **The admin product form saves in one call.** `saveProductAction` → `ProductAdminService.save` writes details, links and status in one transaction, so a failed publish check leaves nothing half-saved. The granular methods the prompt names (`create`, `update`, `setStatus`, `setImages`, `setSizes`, `setColours`, `setCategories`) exist and are tested; the form uses the composite.
8. **Slug history collapses chains.** On a slug change of a live entity, existing redirects to the old slug are retargeted to the new one and an `old → new` row is added, so every redirect is one hop. A redirect whose source becomes a live slug again is deleted.
9. **Cache invalidation is a port.** Services call `CacheInvalidator.invalidate({ tags, paths })` **after** the transaction commits. Production uses `NextCacheInvalidator` (`revalidateTag(tag, { expire: 0 })`, `revalidatePath`); tests use `RecordingCacheInvalidator`. Storefront reads go through `server/http/catalog-pages.ts` (`unstable_cache`, tags `catalog`, `product:<slug>`, `category:<slug>`, `store-options`, revalidate 3600 s; the hourly revalidate also ends expired discounts).
10. **Public asset URLs.** Image keys under `placeholders/` are served from `public/`; other keys need `PUBLIC_ASSETS_URL` (https only), the public R2 domain for catalogue images. It's optional until real images are uploaded; an unset base with a real key is an `InternalError`, never a broken link.
11. **Archive is the admin "delete" for products.** Archived products keep past orders intact and redirect (308) to their first visible collection. Hard delete isn't offered.
12. **The cart drawer still uses copied delivery constants** (cents, matching the settings defaults). Checkout and the product page read the live store options. The cart provider gets the options with prompt 06/07.

## Consequences
- `npm run build` prerenders product and collection pages from the database configured in `.env`. A build with no database fails.
- Playwright serves the build without `DATABASE_URL` (unless the opt-in admin journey runs), so e2e never touches the remote dev database.
- `TODO(opennext)`: OpenNext needs an incremental cache and tag cache (R2 + D1 or KV) configured before deployment, or `revalidateTag` won't reach other Worker instances. That's part of the deployment prompt.
- `TODO(next-config)`: once `PUBLIC_ASSETS_URL` is set, add its host to `images.remotePatterns`, or `next/image` refuses R2 images.
