# Secret Life — Storefront + Vendor Portal (UI)

Next.js 15 (App Router) + React 19 + Tailwind CSS. Uses mock data in `lib/data.ts`.

## Run
```bash
npm install
npm run dev        # http://localhost:3000  (store)   http://localhost:3000/admin  (vendor portal)
```

## Pages
**Store** (`app/(store)`)
- `/` Home: hero with transparent header, Shop the Collections, New Arrivals, Special Offers, brand story
- `/products/[slug]` Product page in the Yarn & Darn layout. The header stays visible from the top of the page. Includes related products ("You may also like"). Koko/Mintpay is hidden.
- `/collections/[slug]` covers each category plus `new-arrivals` and `special-offers`
- `/size-guide` and `/pages/[slug]` (shipping, returns, contact)

**Vendor portal** (`app/admin`, set to noindex)
- `/admin` Overview · `/admin/categories` · `/admin/products` (Clothing) · `/admin/size-guides` · `/admin/orders` (Confirmed / Shipped tabs)

## SEO built in
- Static generation (SSG) for every product and collection page, with ISR (`revalidate`)
- Per-page `generateMetadata`: title, description, canonical URL, Open Graph
- JSON-LD: `ClothingStore`, `Product` (price in LKR, stock status), `BreadcrumbList`
- `sitemap.xml` and `robots.txt` are generated automatically (`/admin` is disallowed)
- Self-hosted fonts and `next/image` (AVIF/WebP, lazy loading) for good Core Web Vitals

## Before launch
- Replace `/public/placeholders/*.svg` with real product photos (3:4 portrait). Then remove `dangerouslyAllowSVG` from `next.config.mjs`.
- Set `NEXT_PUBLIC_SITE_URL` (for example `https://www.secretlife.lk`).
- Replace `lib/data.ts` with a real backend, add admin authentication, and connect a payment gateway (PayHere, etc.).
- Update the WhatsApp number (`94770000000`) and the social links in `components/store/Footer.tsx`.
