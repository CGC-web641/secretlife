# SEO Guidelines — Production Grade

**Project:** Secret Life (personalised photo frames & wall art, Sri Lanka)
**Domain:** `https://www.secretlife.lk` (canonical host; adjust once confirmed)
**Stack:** Next.js 15 App Router (SSG/ISR), `next/image`, `next/font/local`, Metadata API
**Audience:** developers, AI coding agents (Claude Code), and whoever writes the site content
**Companion documents:** `APP_SECURITY_GUIDELINES.md` (headers, caching, JSON-LD escaping) and `PAYHERE_SECURE_CHECKOUT.md`

**Goal:** rank in Sri Lanka for gift and occasion searches ("anniversary gift Sri Lanka", "custom photo frame Colombo", "graduation photo frame"). Turn the Facebook audience (about 175k followers) into direct, organic and returning traffic. Earn rich results (price, breadcrumbs) and fast Core Web Vitals on mid-range Android phones on 4G.

---

## 0. Rules for the AI agent

1. **Every indexable page needs:** a unique `<title>`, a meta description, a canonical URL, exactly one `<h1>`, server-rendered main content, and valid structured data where §5 says so.
2. **Never** render main content (product name, price, description, collection intro) only on the client. It must be in the initial HTML.
3. **Never** add `noindex` to, or remove from the sitemap, any page listed as indexable in §14 without a human decision.
4. **Structured data must describe what is visible on the page.** Never invent ratings, reviews, prices, stock or brands.
5. Use the shared helpers in `lib/seo/*` (`buildMetadata`, `jsonLd`, `productJsonLd`, …). Don't hand-write metadata per page.
6. Run the checks in §16 before marking SEO work done.

---

## 1. Keyword and page strategy

### 1.1 Search intent → page mapping

| Intent (examples) | Target page |
|---|---|
| "photo frames Sri Lanka", "custom photo frame", "personalised photo frame online" | `/collections/personalised` |
| "anniversary gift Sri Lanka", "anniversary photo frame", "gift for wife anniversary" | `/collections/anniversary` |
| "birthday gift Sri Lanka", "birthday photo frame", "gift for amma birthday" | `/collections/birthday` |
| "graduation gift Sri Lanka", "convocation photo frame" | `/collections/graduation` |
| "wedding photo frame", "wedding gift Sri Lanka" | `/collections/wedding` |
| "baby photo frame", "new baby gift Sri Lanka" | `/collections/baby-family` |
| "wall art Sri Lanka", "framed wall art", "living room wall decor Sri Lanka" | `/collections/wall-art` |
| "collage photo frame", "4 photo frame" | `/products/four-photo-collage-frame` |
| "photo frame sizes", "A3 vs A4 frame" | `/pages/size-guide` |
| "how to choose photo for printing" | `/pages/photo-tips` (and journal posts) |
| "photo frame shop Colombo / Kandy / Galle" | home page + Google Business Profile (§11) + delivery page with district list |

- **One primary intent per URL.** Don't build two pages targeting the same phrase (this is called cannibalisation).
- Validate the target phrases with Google Search Console data after launch, and with Google Keyword Planner or the "People also ask" boxes before writing copy.
- **Language:** launch in English (`en-LK`). Sinhala or Tamil pages can come later as separate URLs with `hreflang` (§10). Don't mix languages on one page.

### 1.2 Seasonal calendar

Publish or refresh the relevant landing page and journal post **4–6 weeks before** each of these. Add a promo strip linking to the right collection.

| Season | Timing |
|---|---|
| Valentine's Day | Feb |
| Sinhala & Tamil New Year (Avurudu) | Apr |
| Mother's Day | May |
| Father's Day | Jun |
| Convocation season | varies by university |
| Christmas and year-end | Dec |

---

## 2. Rendering, indexability and status codes

- **Static generation and ISR** for the home, collection, product and info pages (`generateStaticParams` + `revalidate = 300`), plus **on-demand revalidation** (`revalidatePath`) when an admin saves a product or category.
- **Status codes:**

| Situation | Response |
|---|---|
| Unknown slug | `notFound()` → **404** (with a helpful 404 page: search, popular collections) |
| Draft product | **404** |
| Product permanently removed | **301/308** to the closest collection; or **410** if there's no sensible match |
| Slug renamed | **308** permanent redirect from the old slug (keep a `slug_redirects` table, checked in `middleware.ts` or `next.config` redirects) |
| Out of stock / paused (wall art) | Keep the page **200**, show "Currently unavailable", and set `availability: OutOfStock` in structured data. Don't 404. |
| Temporary maintenance | **503** + `Retry-After` |

- **No soft 404s:** never return 200 with an empty "not found" message.
- **Canonical host:**
  - Only `https://www.secretlife.lk` serves pages. The apex and `http` versions permanently redirect (308) to it.
  - Pick one trailing-slash policy (default: no trailing slash) and don't change it.
  - Lowercase URLs only.
- **Never index these** (`noindex` meta **and** excluded from the sitemap; `robots.txt` blocks crawling of admin and checkout):

| Route | Treatment |
|---|---|
| `/admin/**` | `robots: { index:false, follow:false }` + `X-Robots-Tag` |
| `/checkout`, `/checkout/**` | noindex |
| `/cart` (if added), `/search` (if added) | noindex, follow |
| Token pages (`/order/[token]`, `/proof/[token]`) | noindex, nofollow, `Referrer-Policy: no-referrer` |
| Collection URLs with query parameters (`?sort=`, `?page=`) | canonical to the clean collection URL (see §2.1) |
| Preview deployments (`*.vercel.app`) | `X-Robots-Tag: noindex` on all non-production hosts |

### 2.1 Sorting, filtering and pagination

- **Sort and filter state** lives in query parameters, and `<link rel="canonical">` always points to the **clean** collection URL.
- **Pagination** (if a collection grows past about 24 items):
  - `?page=2` pages are **indexable**, each **self-canonical** (don't canonicalise page 2 to page 1), with unique titles ("Anniversary Photo Frames – Page 2").
  - Use plain `<a href>` links between pages. "Load more" buttons must also link to the real paginated URL.
- **Don't link to** sorted or filtered variants from navigation. Use `nofollow` on sort controls if they're links.

---

## 3. URL structure

```
/                                   home
/collections/personalised           all personalised frames
/collections/[occasion]             birthday, anniversary, graduation, wedding, baby-family, wall-art, someone-special
/collections/new-arrivals           (index, but low priority)
/collections/special-offers         (index, refresh copy each campaign)
/products/[slug]                    single canonical URL per product (NOT nested under a collection)
/pages/[slug]                       how-it-works, size-guide, photo-tips, shipping, contact, about, privacy, terms, refunds
/journal/[slug]                     gift guides and how-tos (phase 2)
```

- **Slugs** are lowercase, hyphen-separated, descriptive and stable: `/products/anniversary-names-date-print`. No IDs, dates or stop-word padding.
- **A product in several occasions has one URL.** Collections link to `/products/[slug]`. Don't create `/collections/x/products/y` duplicates.
- Admins can edit slugs, but the old slug is saved for a permanent redirect automatically (§2).

---

## 4. Metadata

### 4.1 Shared builder (`lib/seo/metadata.ts`)

```ts
export function buildMetadata(o: {
  title: string; description: string; path: string; images?: string[]; noindex?: boolean; type?: "website" | "article";
}): Metadata {
  return {
    title: o.title,                                       // root layout template appends " | Secret Life"
    description: o.description,
    alternates: { canonical: o.path },                    // relative; metadataBase makes it absolute
    robots: o.noindex ? { index: false, follow: false } : { index: true, follow: true, "max-image-preview": "large" },
    openGraph: { type: o.type ?? "website", url: o.path, title: o.title, description: o.description, siteName: "Secret Life", locale: "en_LK", images: o.images },
    twitter: { card: "summary_large_image", title: o.title, description: o.description, images: o.images },
  };
}
```

`app/layout.tsx` sets `metadataBase: new URL(SITE_URL)` and `title.template: "%s | Secret Life"`.

### 4.2 Rules per page type

| Page | `<title>` pattern (≤ 60 chars before the brand) | Meta description (140–160 chars) | `<h1>` |
|---|---|---|---|
| Home | `Personalised Photo Frames & Wall Art in Sri Lanka` (`absolute`, with brand at the end) | Value proposition + occasions + "island-wide delivery" + "free digital proof" | "Your moments, beautifully framed" (visually) plus the keyword in the subheading |
| Collection (occasion) | `{Occasion} Photo Frames & Gifts in Sri Lanka` | Occasion-specific copy and a call to action; never shared between collections | `{Occasion} Photo Frames` |
| Personalised (all) | `Custom Photo Frames – Upload Your Photo` | — | `Personalised Photo Frames` |
| Product (personalised) | `{Product name} – Custom Photo Frame` | What it is, sizes, "from Rs X", proof before printing | Product name |
| Product (wall art) | `{Product name} – Framed Wall Art` | Style, room suggestion, sizes, "from Rs X" | Product name |
| Info page | `{Topic}` (e.g. `Photo Frame Size Guide`) | Specific answer summary | Topic |
| Journal | `{Article title}` | Article summary | Article title |

- **Descriptions are written, not generated** from the first 155 characters of the body. Admin product and collection forms need **separate SEO title and description fields**, with a live preview and character counters (as in the admin mockup).
- **No duplicate titles or descriptions** across the site. CI checks this (§16).
- Prices in descriptions must match the actual "from" price. Regenerate on save.

### 4.3 Social images (Open Graph)

- **Default:** `app/opengraph-image.tsx` (1200×630) with the logo, the tagline and a hero frame mockup.
- **Per product:** `app/products/[slug]/opengraph-image.tsx`, generated with `next/og`, showing the product photo, name and "from Rs X" in brand fonts. This matters a lot, because most traffic will come from Facebook and WhatsApp shares.
- **Per collection:** the collection cover image plus the occasion name.
- Test with the Facebook Sharing Debugger before each campaign. After changing an image, re-scrape there.

---

## 5. Structured data (JSON-LD)

Always serialize with the safe `jsonLd()` helper (see `APP_SECURITY_GUIDELINES.md` §8). Validate with Google's Rich Results Test and the Schema.org validator.

### 5.1 Site-wide (in the root store layout)

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://www.secretlife.lk/#org",
      "name": "Secret Life",
      "url": "https://www.secretlife.lk",
      "logo": "https://www.secretlife.lk/brand/logo-512.png",
      "slogan": "The place of secret hearts",
      "sameAs": ["https://www.facebook.com/<page>", "https://www.instagram.com/<handle>"],
      "contactPoint": { "@type": "ContactPoint", "telephone": "+94-7X-XXX-XXXX", "contactType": "customer service", "areaServed": "LK", "availableLanguage": ["en", "si"] }
    },
    {
      "@type": "WebSite",
      "@id": "https://www.secretlife.lk/#website",
      "url": "https://www.secretlife.lk",
      "name": "Secret Life",
      "publisher": { "@id": "https://www.secretlife.lk/#org" },
      "inLanguage": "en-LK"
    }
  ]
}
```

- If the client has a **physical studio or pickup point**, use `"@type": ["Organization", "Store"]` with `address`, `geo`, `openingHoursSpecification` and `telephone`, and make it match the Google Business Profile **exactly** (§11).
- Add a `WebSite` `SearchAction` **only** if a working `/search?q=` page exists.

### 5.2 Product pages

Use `Product` with one `Offer` per size (or an `AggregateOffer` if there are many sizes). Add shipping and return details so the page qualifies for merchant listing features.

```json
{
  "@context": "https://schema.org",
  "@type": "Product",
  "@id": "https://www.secretlife.lk/products/classic-photo-frame#product",
  "name": "Classic Personalised Photo Frame",
  "description": "…same text as the visible description…",
  "image": ["https://www.secretlife.lk/images/products/classic-photo-frame-oak-1200.jpg"],
  "sku": "SL-CPF",
  "brand": { "@type": "Brand", "name": "Secret Life" },
  "category": "Home & Garden > Decor > Picture Frames",
  "offers": [
    {
      "@type": "Offer",
      "name": "A4 – 8.3 × 11.7 in",
      "sku": "SL-CPF-A4",
      "price": "3490.00",
      "priceCurrency": "LKR",
      "availability": "https://schema.org/InStock",
      "itemCondition": "https://schema.org/NewCondition",
      "url": "https://www.secretlife.lk/products/classic-photo-frame",
      "seller": { "@id": "https://www.secretlife.lk/#org" },
      "shippingDetails": {
        "@type": "OfferShippingDetails",
        "shippingRate": { "@type": "MonetaryAmount", "value": "400", "currency": "LKR" },
        "shippingDestination": { "@type": "DefinedRegion", "addressCountry": "LK" },
        "deliveryTime": {
          "@type": "ShippingDeliveryTime",
          "handlingTime": { "@type": "QuantitativeValue", "minValue": 3, "maxValue": 5, "unitCode": "DAY" },
          "transitTime": { "@type": "QuantitativeValue", "minValue": 2, "maxValue": 4, "unitCode": "DAY" }
        }
      },
      "hasMerchantReturnPolicy": {
        "@type": "MerchantReturnPolicy",
        "applicableCountry": "LK",
        "returnPolicyCategory": "https://schema.org/MerchantReturnNotPermitted",
        "description": "Personalised items are made to order and can't be returned unless damaged on arrival."
      }
    }
  ]
}
```

- **Prices** are numeric strings with 2 decimals and no currency symbol. They come from the same server pricing function as checkout.
- **Sale prices:** `price` is the discounted price. Add `priceValidUntil` (the campaign end date) while an offer runs. Optionally show the original as `priceSpecification` with `"priceType": "https://schema.org/StrikethroughPrice"`.
- **Handling time** includes design and proof time. Keep it honest.
- **The return policy must match the published refund policy page.** If wall art *can* be returned, give wall-art products a `MerchantReturnFiniteReturnWindow` policy with `merchantReturnDays`.
- **Reviews and ratings:** only when real, on-site reviews exist (phase 2). Never import Facebook review counts into `aggregateRating`.

### 5.3 Other page types

| Page | Schema |
|---|---|
| Product and collection pages | `BreadcrumbList` (Home › Occasion › Product); its names and URLs must match the visible breadcrumb |
| Collection page | `CollectionPage` + `ItemList` of product URLs, in the displayed order |
| How it works | `WebPage` only. Google no longer shows HowTo rich results, so plain content is fine. |
| FAQ blocks (product, shipping) | `FAQPage` may be added for clarity, but don't expect FAQ rich results (Google limits them to authoritative government and health sites). Only for questions actually shown on the page. |
| Journal post | `BlogPosting` with `headline`, `datePublished`, `dateModified`, `author` (Organization or a real person), `image` |

---

## 6. Content guidelines

### 6.1 Collection (occasion) pages

- **Intro copy:** 60–100 words above the grid (what the collection is and who it's for), plus 200–400 words below it (sizes, gift ideas, delivery timing, FAQs). Write it uniquely for each occasion. **No templated copy with only the word swapped.**
- **Link out** to 2–3 related collections and the size guide or photo tips.
- **Show trust signals:** a free digital proof, island-wide delivery, cash on delivery, and delivery-time guidance (e.g. "Order by the 10th for Valentine's delivery").

### 6.2 Product pages

- **Original description**, 120–250 words. Cover:
  - what you get
  - who it's for
  - the occasion
  - the sizes and where each fits (desk, shelf, wall)
  - frame materials
  - print quality
  - the proof process
- **Specs table:** sizes, frame colours, glazing, mounting, what's included.
- **"Perfect for"** links to the relevant occasion collections (internal links).
- **A short FAQ** (3–5 questions): "Can I use a WhatsApp photo?", "How long until I see the proof?", "Can you remove the background?"
- **Customer gallery** (phase 2): real framed results, used **with written consent only**, with alt text describing the frame and not the people.

### 6.3 Journal (phase 2, ongoing)

- **Publish 2–4 articles a month** aimed at gift and occasion questions, for example:
  - "25 Anniversary Gift Ideas in Sri Lanka"
  - "How to Choose the Right Photo for a Large Print"
  - "Graduation Gift Guide 2027"
  - "Gallery Wall Ideas for Small Living Rooms"
- **Each article links** to 2–5 relevant products and collections with descriptive anchor text.
- **Quality bar:**
  - written for people, with no keyword stuffing
  - shows real experience (the studio's own photos and process)
  - names an author or "Secret Life Studio", with a short bio
  - has accurate dates; update `dateModified` only for real updates

### 6.4 Things to avoid

- Thin or duplicate pages (empty collections, tag pages, or "city" doorway pages such as "photo frames Kandy" that repeat the same content).
- Hidden text, keyword-stuffed alt text, auto-generated articles published without editing.
- Copying descriptions from suppliers or competitors.

---

## 7. Images

- **Real photography replaces the SVG placeholders before launch:**
  - Each product gets a lifestyle shot (frame on a wall in context) plus a clean front shot.
  - **4:5** ratio, at least **1600 px** on the long side.
- **File names** are descriptive and hyphenated, e.g. `anniversary-names-date-print-walnut-frame.jpg`. Don't use `IMG_2034.jpg`.
- **Delivery:** always through `next/image`. AVIF/WebP is set up. Set correct `sizes` for each layout. Use `priority` **only** on the main LCP image (the home hero and the first product image).
- **Alt text** describes the image for someone who can't see it, and includes the product naturally:
  - ✅ `"Anniversary names and date print in a walnut frame hanging above a sofa"`
  - ❌ `"photo frame photo frame Sri Lanka best gift"`
  - The hover/secondary image on product cards is decorative → `alt=""`.
- **Customer-uploaded photos are never indexable.** They live in the private bucket and are never in sitemaps or public HTML (see the security guidelines).
- **Image sitemap:** product images are included via `images` in `sitemap.ts` entries (Next.js supports this).

---

## 8. Performance and Core Web Vitals

**Targets (75th percentile of real users, mobile):** **LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1.** Test on a throttled mid-range Android device on 4G, which is typical of the Sri Lankan audience.

| Area | Rule |
|---|---|
| LCP | Hero and main product image: `priority`, correctly sized, AVIF/WebP, no lazy loading. Avoid text or image carousels above the fold. |
| Fonts | Self-hosted with `next/font/local` (already done), `display: swap`. Keep to 3 font files or fewer per page and preload only what's above the fold. Consider subsetting Cormorant to the weights actually used. |
| JavaScript | Server components by default. Client components only for interactivity (configurator, cart, checkout). Budget: **≤ 170 KB gzipped first-load JS** on product pages. Check with `@next/bundle-analyzer`. |
| Third-party scripts | Meta Pixel and GA4 load through `next/script` with `strategy="afterInteractive"` (or `lazyOnload`), and only after consent. **No** chat widgets or heavy embeds on product pages; the WhatsApp button is a plain link. |
| CLS | Set width and height (or `fill` with an aspect-ratio box) on every image. Reserve space for the announcement bar and cart badge. Don't inject banners above existing content. |
| INP | Keep event handlers light. Do photo-preview processing off the main thread (`createImageBitmap`, Web Worker for resizing). Use `startTransition` for non-urgent state updates. |
| Caching | Static pages served from the CDN. Long-lived `immutable` cache headers on `/_next/static`. ISR so pages are rarely regenerated on a visitor's request. |
| Region | Host the CDN and functions close to Sri Lanka (Singapore or Mumbai). |

Monitor real-user data with Vercel Speed Insights or `web-vitals` sent to analytics, plus the Search Console Core Web Vitals report.

---

## 9. Internal linking and navigation

- The main navigation links occasions directly (already in the UI). The footer links every collection and key info page.
- **Breadcrumbs** on product and collection pages, shown on the page and in structured data.
- **Product pages** link to:
  - every occasion the product belongs to
  - "You may also like" (4 related products)
  - the size guide and photo tips
- **Collection pages** link to sibling occasions and one or two journal guides.
- **Journal posts** link to products and collections. Collections link back to the most relevant guide.
- Anchor text is descriptive ("anniversary photo frames"), not "click here".
- Every indexable page is reachable within **3 clicks** of the home page. No orphan pages: CI compares sitemap URLs against internal links (§16).

---

## 10. Sitemaps, robots and language

### 10.1 `app/sitemap.ts`

- Include: home, every visible collection, every **active** product, info pages and journal posts. Exclude drafts, noindex pages, token pages and pages with query parameters.
- **`lastModified` must be real:** use the product's `updatedAt` or the collection's latest product change. Don't stamp `new Date()` on everything.
- Include product images (`images: [url]`).
- If there are more than about 5,000 URLs later, split into several sitemaps with `generateSitemaps()`.

### 10.2 `app/robots.ts`

```ts
export default function robots(): MetadataRoute.Robots {
  const isProd = process.env.VERCEL_ENV === "production" || process.env.APP_ENV === "production";
  if (!isProd) return { rules: [{ userAgent: "*", disallow: "/" }] };      // staging/previews never indexed
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/checkout", "/api/", "/order/", "/proof/"] }],
    sitemap: "https://www.secretlife.lk/sitemap.xml",
    host: "https://www.secretlife.lk",
  };
}
```

**Note:** `robots.txt` blocking stops crawling, not indexing. Pages that must never appear in results *also* need `noindex` (they do, see §2), and must **not** be blocked in `robots.txt` if you rely on crawlers seeing their `noindex`. Use `X-Robots-Tag` headers for `/admin` and token routes so it's covered either way.

### 10.3 Language and region

- `<html lang="en">`. Open Graph `locale: en_LK`. Content uses Sri Lankan context (LKR, districts, local occasions).
- **Future Sinhala or Tamil versions:** separate URLs (`/si/...`, `/ta/...`) with full translations, reciprocal `hreflang` (`en-LK`, `si-LK`, `ta-LK`, `x-default`) in `alternates.languages`, and a language switcher made of plain links. **Never** auto-redirect visitors by IP or browser language.

---

## 11. Local SEO

- **Google Business Profile:**
  - If the client has a studio or pickup location, create a **Store** profile. Otherwise, create a **service-area business** covering the districts they deliver to.
  - Category: "Picture frame shop" (primary), plus "Gift shop" and "Photo shop" if relevant.
  - Add real photos of the studio, the framing process and finished frames. Post weekly offers and new products.
- **NAP consistency:** the business **N**ame, **A**ddress (if public) and **P**hone must be identical on the website footer, the contact page, the structured data, Google Business Profile, the Facebook page and local directories.
- **Reviews:** after delivery, send a review request (WhatsApp or email) linking to the Google review form. Reply to every review. Never pay for reviews or filter out negative ones.
- **Citations:** list the business in reputable Sri Lankan directories and on gift or wedding vendor sites. Get mentions from local wedding planners, photographers and universities (for graduation season). These are high-value, relevant links.
- **Delivery page:** list the districts and typical delivery times, which helps local intent without creating doorway pages.

---

## 12. Social, feeds and campaigns

- **Facebook and Instagram are the main traffic sources:**
  - Every share needs a strong Open Graph image (§4.3).
  - Link to **specific** collection or product URLs, never to the home page by default.
  - Add `utm_source`/`utm_medium`/`utm_campaign` tags to campaign links. Canonical tags keep UTM URLs out of the index.
- **Product feed:** generate `/feeds/products.xml` (RSS 2.0 with `g:` namespace) or a CSV from the same data as structured data. Use it for:
  - **Meta Commerce Manager** (a Facebook/Instagram Shop catalogue)
  - **Google Merchant Center** free listings (if available for Sri Lanka at launch time; check the country list)
  
  Each feed item has id, title, description, link, image_link, price `"3490.00 LKR"`, availability, brand, condition and `google_product_category`. Keep prices in sync on every product save.
- **Tracking:** install the Meta Pixel and the Conversions API (server-side, sending hashed email and phone only after consent) for ad attribution. Events: `ViewContent`, `AddToCart`, `InitiateCheckout`, `Purchase` (fired **server-side** from the verified payment notification, never from the return page).

---

## 13. Analytics and Search Console

- **Google Search Console:**
  - Verify with a **Domain property** (DNS TXT record) so all subdomains and protocols are covered.
  - Submit the sitemap. Watch Indexing, Core Web Vitals, Enhancements (Products, Breadcrumbs) and Manual actions.
- **Bing Webmaster Tools:** import from Search Console (this also feeds some AI search assistants).
- **GA4:**
  - E-commerce events: `view_item_list`, `view_item`, `add_to_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `purchase` (server-confirmed).
  - Custom events: `photo_uploaded`, `size_guide_opened`, `proof_approved`.
  - **No personal data** in events. Strip tokens and `?t=` parameters from page URLs.
- **Consent:**
  - A cookie banner with Accept and Reject given equal prominence.
  - Analytics and pixels load only after consent.
  - Use Google Consent Mode v2 if GA4 is used.
- **Monthly report:** clicks and impressions by page group, top queries, CTR by title (rewrite titles with low CTR), Core Web Vitals pass rate, and conversion rate by landing page.

---

## 14. Page reference table

| Route | Indexable | In sitemap | Canonical | Structured data | Revalidate |
|---|:-:|:-:|---|---|---|
| `/` | ✓ | ✓ (priority 1.0) | `/` | Organization, WebSite | 300 s + on demand |
| `/collections/[occasion]` | ✓ | ✓ | self (no params) | CollectionPage, ItemList, BreadcrumbList | 300 s + on demand |
| `/collections/personalised` | ✓ | ✓ | self | as above | 300 s |
| `/collections/new-arrivals`, `/special-offers` | ✓ | ✓ | self | as above | 300 s |
| `/products/[slug]` | ✓ | ✓ (+ images) | self | Product (+ Offers, shipping, returns), BreadcrumbList | 300 s + on demand |
| `/pages/[slug]` | ✓ | ✓ | self | WebPage (FAQPage where relevant) | 1 day |
| `/journal/[slug]` | ✓ | ✓ | self | BlogPosting, BreadcrumbList | on demand |
| `/checkout/**` | ✗ | ✗ | — | — | dynamic |
| `/order/[token]`, `/proof/[token]` | ✗ | ✗ | — | — | dynamic, no-store |
| `/admin/**` | ✗ | ✗ | — | — | dynamic, no-store |
| 404 | ✗ (404 status) | ✗ | — | — | — |

---

## 15. Changes needed in the current codebase

Gaps found in the UI prototype:

- [ ] **Safe JSON-LD:** replace `JSON.stringify` with the safe `jsonLd()` helper in the store layout and on product pages.
- [ ] **Product schema:** switch `AggregateOffer` to per-size `Offer` objects with `shippingDetails`, `hasMerchantReturnPolicy` and `priceValidUntil` while a discount is active.
- [ ] **Collection schema:** add `CollectionPage` + `ItemList` + `BreadcrumbList` JSON-LD, and intro and outro copy fields (editable in the admin "Occasions" drawer).
- [ ] **Social images:** add `opengraph-image.tsx` for the root, products and collections.
- [ ] **Sitemap dates:** `sitemap.ts` should use real `updatedAt` values and include product images. Drop `new Date()` for every entry.
- [ ] **`robots.ts`:** disallow everything outside production. Add `/api/`, `/order/` and `/proof/` to the disallow list in production.
- [ ] **SEO fields:** add SEO title and description fields (with counters) to the admin product and occasion forms. Save old slugs as redirects when a slug changes.
- [ ] **Out-of-stock handling:** show "Currently unavailable" with `OutOfStock` schema instead of a 404 (drafts still 404).
- [ ] **Sort control:** the collection page's sort `<select>` should update the query parameter without changing the canonical.
- [ ] **Real photos:** replace the placeholder SVGs, then remove `dangerouslyAllowSVG`.
- [ ] **Home page `<h1>`:** consider putting the primary keyword in the hero's subheading or eyebrow line (keep the emotional headline as the visual `<h1>`).
- [ ] **Organization data:** add a `contactPoint` and real `sameAs` links (the Facebook page and Instagram).

---

## 16. Pre-launch and CI checks

**Automated (CI on every pull request):**
- [ ] Build passes.
- [ ] Every route in the sitemap returns **200** and is self-canonical.
- [ ] Every indexable page has exactly one `<h1>`, a title and a description. No duplicate titles or descriptions across the sitemap.
- [ ] JSON-LD on product, collection and home pages parses and validates against a schema (e.g. `schema-dts` types plus a JSON-LD validation step).
- [ ] No `noindex` on indexable routes. `noindex` is present on checkout, admin and token routes.
- [ ] Lighthouse CI on `/`, one collection and one product (mobile): **SEO ≥ 95, Performance ≥ 85, Accessibility ≥ 90, Best Practices ≥ 95**. Budgets enforced.
- [ ] Link checker: no broken internal links, and no sitemap URL without at least one internal link (orphan check).

**Manual (before launch):**
- [ ] Rich Results Test passes for one product and one collection page.
- [ ] Facebook Sharing Debugger and the WhatsApp preview show the correct image and title for the home page, a collection and a product.
- [ ] Search Console domain property is verified and the sitemap submitted. Bing Webmaster is imported.
- [ ] The apex and `http` versions redirect to `https://www.` in a single hop.
- [ ] Staging and preview hosts return `noindex` and disallow everything.
- [ ] Google Business Profile is created and verified. NAP matches the website.
- [ ] GA4, the Meta Pixel and consent are verified (no tags fire before consent).
- [ ] Every product has real photos, original descriptions, SEO title and description, and correct prices in structured data.

**Ongoing (monthly):**
- [ ] Review Search Console queries and rewrite titles and descriptions with low CTR. Add FAQs for frequent questions.
- [ ] Check Core Web Vitals and the indexing report. Fix any "Crawled – currently not indexed" pages by improving or merging them.
- [ ] Publish or refresh content for the next season (§1.2). Refresh Special Offers copy and `priceValidUntil`.
- [ ] Request reviews from recent customers. Respond to all reviews.
