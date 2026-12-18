# Secret Life — Personalised Photo Frames & Wall Art (UI prototype)

A UI prototype for **Secret Life** ("The place of secret hearts"). Customers upload photos for a birthday, anniversary, graduation, wedding or new baby. The studio edits the photos, sends a digital proof for approval, then prints, frames and delivers. The studio also sells ready-made **wall art**.

The design follows **yarnndarn.lk**: a minimal, editorial look with letter-spaced uppercase type, a transparent header over the hero, and a two-column product page. It also borrows from **suwada.lk**: a "Shop by Occasion" quick-link row, a gift finder, a promise strip and gift-wrap options.

Built with Next.js 15 (App Router), React 19, TypeScript and Tailwind CSS 3. **This is the UI only.** The demo data for local development lives in the dev seed (`server/db/seed/data/`); the app reads the database through the server modules. See ADR 0004 for the folder layout.

## Run
```bash
npm install
npm run dev
# Store:         http://localhost:3000
# Vendor portal: http://localhost:3000/admin
```
Tip: open `/checkout` directly and click **Load sample cart** to preview checkout without adding items first.

## Page map
| Route | What it is |
|---|---|
| `/` | Home: hero, occasion quick links, Shop by Occasion, How it works, New Arrivals, Special Offers, Wall Art, gift finder, story, promise strip |
| `/collections/[slug]` | `personalised`, `new-arrivals`, `special-offers`, plus each occasion (`birthday`, `anniversary`, `graduation`, `wedding`, `baby-family`, `wall-art`) |
| `/products/[slug]` | Product page: gallery, size (price updates), frame colour, **photo upload slots**, text fields, designer notes, to-scale size guide, related products. The header is always visible and there is no Koko. |
| `/checkout` | 3 steps: **1 Photos & details** (upload any missing photos, edit text, choose WhatsApp or email for the proof) → **2 Delivery** (address, occasion and needed-by date, gift wrap, express design, wall-mount kit) → **3 Payment** (card via PayHere, cash on delivery, bank transfer with slip upload) |
| `/checkout/success` | Confirmation with a "what happens next" timeline |
| `/pages/[slug]` | how-it-works, size-guide, photo-tips, shipping, contact |
| `/admin` | Overview: KPIs, order pipeline, occasion deadlines, latest customer uploads, sales chart |
| `/admin/orders` | Orders in 5 tabs: New (photos received) → In design → Awaiting approval → Printing & framing → Shipped. Each order shows the customer's photos (lightbox and download), the personalisation text, the needed-by date and the shipping details. Actions: send proof, approve or request changes, production checklist, ship with courier and tracking number. |
| `/admin/products` | Frames & Wall Art: product type, required photo count, text fields, price per size, frame colours, discount, SEO preview |
| `/admin/categories` | Occasions & Collections: which ones appear on the home page |
| `/admin/options` | Sizes & Frames: shared frame sizes and default prices, frame colours and their extra charge, checkout extras |

## SEO
- Product, collection and info pages are built at deploy time and refreshed every 5 minutes.
- Each page sets its own title, description, canonical URL and link-preview details.
- Google also gets structured data: the store, each product with its LKR price range, and breadcrumbs.
- `sitemap.xml` and `robots.txt` are generated automatically. `/admin` and `/checkout` are excluded from search.
- Fonts are self-hosted and images go through `next/image`, both of which help page speed.

## Not built yet
- Real photo storage (S3, Cloudinary or Supabase), a database, admin login, a PayHere integration, and sending email or WhatsApp notifications.
- Uploaded photos currently exist only as in-browser previews.
- Placeholder SVG mockups in `public/placeholders` need replacing with real product photos. After that, remove `dangerouslyAllowSVG` from `next.config.mjs`.
