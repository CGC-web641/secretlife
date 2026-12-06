# Secret Life UI — validation report

**Date:** 6 December 2026
**Build:** Next.js 16.5.0 (Turbopack) production build, `next start`
**Commits covered:** `fa85672` … `c84abf8` on `main` (8 commits after the frames import `c095ec8`)
**Scope:** UI prototype only. Mock data and client-side state were kept. No backend, database, auth, payment SDK or analytics was added. Koko and Mintpay were not reintroduced, there is no Best Sellers section, and the placeholder SVGs are untouched. No new UI libraries were added.

## Summary

| | Result |
|---|---|
| Checklist checks (real browser, Playwright + Chromium) | **55 / 55 pass** |
| axe-core accessibility violations | **0** across 32 pages × 2 viewports (1440×900, 390×844) |
| Horizontal scroll at 390px / tap targets under 40px / overflowing text | **none / none / none** |
| Console errors or hydration warnings: production | **0 errors**; 1 benign browser warning, see [Remaining issues](#remaining-issues) |
| Console errors or hydration warnings: `next dev` | **0** across all 32 pages × 2 viewports (after fixing one duplicate-key error) |
| Lighthouse SEO / Accessibility / Best Practices | **100 / 100 / 100** on home and product, desktop and mobile (targets: ≥95 / ≥90 / ≥90) |
| `tsc --noEmit`, `eslint .`, `next build` | all clean |

## How it was tested

- I wrote a Playwright script that clicks through every checklist item the way a customer or store owner would. It uploads real image files, drags and drops them, fills checkout with valid and invalid data, and moves an order through every admin stage.
- Every page was opened at 1440×900 and 390×844. On each one the script:
  - ran axe-core (WCAG 2.1 AA rules)
  - checked horizontal scroll, tap-target size (minimum 40px) and text overflow
  - checked alt text and heading order
  - collected every console error and warning
- The same page audit was repeated against `next dev`, because React reports hydration mismatches only in development.
- Lighthouse 12 ran on the home and product pages for both form factors. The "before" scores come from the frames import commit (`c095ec8`).

## Pass / fail by checklist item

Evidence is what the script observed in the browser on the final build.

#### Storefront

| Result | Check | Evidence |
|---|---|---|
| ✅ Pass | Announcement bar rotates its messages | "Get free delivery on all orders over Rs 12,000!" → "Free digital proof before every print" → (Next) "Need it for a special date? Tell us at checkout" |
| ✅ Pass | Home header is transparent over the hero and solid white after scrolling | at top rgba(0, 0, 0, 0); scrolled rgba(255, 255, 255, 0.95), fixed top=0 |
| ✅ Pass | Header is solid and visible from the top on every other page (product, collection, info) | solid white, dark icons, sticks to the top after scrolling on all 4 pages |
| ✅ Pass | Main menu items are New Arrivals, Birthday, Anniversary, Graduation, Wedding, Wall Art, Special Offers | New Arrivals, Birthday, Anniversary, Graduation, Wedding, Wall Art, Special Offers |
| ✅ Pass | Home page sections are in the required order, with no Best Sellers section | order ok=true; How it works steps=4; footer=1; best sellers=false |
| ✅ Pass | Product cards show From price, −% badge, NEW badge, photo tag, and the second image on hover | birthday card: -10% | NEW | ADD YOUR PHOTO | BIRTHDAY MEMORY FRAME | From Rs 3,490.00Rs 3,141.00; collage tag "Add 4 photos"; hover image opacity 0→1 |
| ✅ Pass | Personalised product: size changes the price and the frame-colour charge is added | Medium 4667 → Large 6792; White 6792 → Oak 7047 (15% off, so +300 shows as +255) |
| ✅ Pass | Size guide modal opens, shows sizes to scale, and closes (button and Esc) | 4 sizes listed; Esc closes=true; close button=true |
| ✅ Pass | Photo upload slots equal photoSlots; click, drag-and-drop, preview, replace and remove all work | slots=4 (product has 4); click upload → 1 preview; drop → family-photo-1.png, dragged-photo.png; replace → family-photo-3.png; remove → 1 preview(s), counter "1/4 photos" |
| ✅ Pass | Text fields match the product's textFields, designer notes field and proof note are present | collage (title): 1 field; anniversary (names, date, message): Name(s) to print / Special date / Short message / quote; notes=1; proof note=1 |
| ✅ Pass | Add to cart opens the cart drawer | drawer x=992 of 1440 |
| ✅ Pass | Cart drawer shows size & colour, photo thumbnails and the 'Add at checkout' warning | LARGE · 16 × 20 IN · NATURAL OAK; thumbnails=2; warning=true |
| ✅ Pass | Cart: quantity change and remove work; free-delivery progress bar towards Rs 12,000 | subtotal 7047 → +1 qty 14094 → −1 7047; progress 12000/12000 "You've unlocked free delivery"; lines 1 → remove → 0 |
| ✅ Pass | Wall art product page has no personalisation box | personalise sections on 3 wall-art pages: 0, 0, 0 |
| ✅ Pass | Every product page: 'You may also like' row, no Koko/Mintpay, correct breadcrumb, valid Product + BreadcrumbList JSON-LD | all 10 product pages OK (example offers: LKR AggregateOffer with low/high price) |

#### Checkout

| Result | Check | Evidence |
|---|---|---|
| ✅ Pass | Cart Checkout button goes to /checkout | /checkout |
| ✅ Pass | Step 1: personalised items show upload slots and text fields; wall art shows 'no photos needed'; proof via WhatsApp or email | 2 items; 4 upload slots; 1 text field(s); wall art note=1; proof options=2 |
| ✅ Pass | Step 1: cannot continue with missing photos (clear error + item highlighted) | "Please add 2 more photos to continue. The items that still need photos are outlined below."; highlighted items=1; still on step 1=true |
| ✅ Pass | Step 2: required fields validated (email, mobile, first name, address, city) | empty → invalid: Email, Mobile number (WhatsApp), First name, Address, City; bad email/phone → "Enter a valid email address" / "Enter a Sri Lankan mobile number, e.g. 077 123 4567" |
| ✅ Pass | Step 2: district dropdown lists all 25 districts of Sri Lanka | 25 districts (Colombo, Gampaha, Kalutara … Mullaitivu, Kilinochchi) |
| ✅ Pass | Step 2: occasion and needed-by date; Express design suggested when under 6 days away | 7 occasions; 10 days away → warning shown=false; 3 days away → "That's only 3 days away. Add Express design below so we can make it in time." |
| ✅ Pass | Step 2: extras (gift wrap with card message, express design, wall-mount kit) update the summary total | total 8557 → gift wrap 9007 (+450) → express 9757 (+750) → mount 10007 (+250); card message box=1; warning becomes confirmation=true |
| ✅ Pass | Step 3: review rows with working Change links | 4 rows; "4 photos uploaded · proof via WhatsApp"; Change contact → step 2 (email kept: nethmi.perera@example.com); Change photos → step 1=true |
| ✅ Pass | Step 3: card (PayHere), cash on delivery and bank transfer (bank details + slip upload) are selectable | COD → Place order button=1; bank details=1, slip uploaded=1; card mentions PayHere=true |
| ✅ Pass | Step 3: terms must be ticked before placing the order | disabled before=true, after ticking=false |
| ✅ Pass | Order summary is correct on every step (items, photo status, subtotal, extras, shipping Rs 400 / free over Rs 12,000, total in LKR) | Step 1: 2 items, subtotal 8157, extras 0, shipping 400, total 8557 | Step 2: 2 items, subtotal 8157, extras 1450, shipping 400, total 10007 | Step 3: 2 items, subtotal 8157, extras 1450, shipping 400, total 10007 |
| ✅ Pass | Free delivery applies at Rs 12,000 and over | subtotal 12490 → shipping "Free", total 12490 |
| ✅ Pass | Placing the order goes to /checkout/success | /checkout/success?order=SL2052 |
| ✅ Pass | Empty cart at /checkout shows 'Load sample cart', which works | empty state=true; after loading: 3 items in step 1 |
| ✅ Pass | Prices are formatted as Rs 1,234.00 | 62 prices checked; non-matching price displays: none; marketing copy uses rounded amounts: "Rs 12,000" |

#### Storefront (mobile)

| Result | Check | Evidence |
|---|---|---|
| ✅ Pass | Mobile hamburger menu opens, lists the menu, navigates and closes (also with Esc) | 7 links; Esc closes=true; tapped Wedding → /collections/wedding, menu closed=true |

#### Vendor portal

| Result | Check | Evidence |
|---|---|---|
| ✅ Pass | Sidebar: Overview, Orders, Frames & Wall Art, Occasions, Sizes & Frames | Overview, Orders, Frames & Wall Art, Occasions, Sizes & Frames |
| ✅ Pass | Mobile: the admin top tab bar works | 5 tabs; tapped Sizes & Frames → /admin/options (current: Sizes & Frames) |
| ✅ Pass | Overview: KPI cards, 5-stage pipeline linking to /admin/orders?stage=…, deadlines with urgency colours, latest uploads, 7-day chart | KPIs=4; pipeline links=5; deadlines #SL2050:2 days:red, #SL2047:3 days:red, #SL2051:4 days:amber, #SL2048:6 days:amber, #SL2049:8 days:grey; uploads=6; bars=7; Awaiting approval link opens tab "Awaiting approval" |
| ✅ Pass | Orders: 5 tabs with counts, sorted by needed-by date | 1 New · Photos received 2 | 2 In design 1 | 3 Awaiting approval 1 | 4 Printing & framing 1 | 5 Shipped 1; New tab order: #SL2050, #SL2051 (needed by Dec 8, 10) |
| ✅ Pass | Order card shows items, photos (lightbox with Download original, Esc closes), personalisation, notes, gift message, add-ons, needed-by badge, payment, shipping with Copy & WhatsApp | all fields present=true; Copy=1; WhatsApp → https://wa.me/94771234567; lightbox download="SL2051_item1_photo1.jpg"; Esc closes=true |
| ✅ Pass | Needed-by badge: red at ≤3 days, amber at ≤6 days | 2d left=red, 4d left=amber |
| ✅ Pass | Start design moves the order to In design | "Order #SL2051 moved to In design.View"; now in In design=true |
| ✅ Pass | Upload & send proof: modal with proof upload and message; moves to Awaiting approval | proof upload=1; message "Hi Nethmi! Here's the design proof for your order …"; now Awaiting approval=true |
| ✅ Pass | Changes requested records a note and increases the revision count | save disabled until a note is typed=true; design card shows "Revision 1: Make the names bigger and use a warmer tone"; resent proof shows "Sent 6 Dec, 12:13 · 1 revision" |
| ✅ Pass | Customer approved moves the order to Printing & framing | now in Printing & framing=true |
| ✅ Pass | Production checklist must be fully ticked before Mark as shipped; ship with courier and tracking number | disabled with 0/4, 3/4, 4/4 ticked: true, true, false; couriers: Koombiyo, Domex, Pronto, Prompt Xpress, Sri Lanka Post; ship disabled until tracking=true; shipped card shows Domex DX7781203=true |
| ✅ Pass | Frames & Wall Art: tabs, search and occasion filter | all=11; wall art tab=4; search "wedding"=1; Graduation filter=2 |
| ✅ Pass | Edit drawer: switching type shows photo count and text fields only for personalised; occasions, images, size prices, colours, offer %, SEO preview all work; Esc closes | personalised [photos, text fields]=1,1 → wall art 0,0 → back 1,1; SEO says "Framed Print" for wall art=true; occasion chip false→true; images 3→add 4→remove 3; A3 price disabled true→false; colour true→false; SEO preview follows the name=true; Esc closes=true |
| ✅ Pass | Occasions: visibility and home-page toggles work; hidden occasions can't be featured; add/edit drawer works | visible true→false (featured switch disabled=true, unset=false); featured toggles false; reorder: first row Birthday→Anniversary; add: save disabled until named=true, slug "mother-s-day", row added=true; edit drawer=true |
| ✅ Pass | Sizes & Frames: sizes editable with live preview; colour picker and extra charge; checkout extras editable | preview 8px×10.6667px → 13.3333px×10.6667px (Preview of 10 by 8 inch frame); colour pickers=5; Matte Black charge=150; gift wrap price=500; save shows "Saved" |
| ✅ Pass | Admin pages are hidden from search (noindex) | /admin: noindex, nofollow, /admin/orders: noindex, nofollow, /admin/products: noindex, nofollow, /admin/categories: noindex, nofollow, /admin/options: noindex, nofollow |

#### SEO and quality

| Result | Check | Evidence |
|---|---|---|
| ✅ Pass | Every store page has a unique title and meta description, and its h1 comes before any h2 | 25 store pages: unique titles and descriptions, exactly one h1 and it comes first |
| ✅ Pass | Canonical URL on each store page points to itself | all 25 canonical URLs correct |
| ✅ Pass | sitemap.xml lists every product, collection and info page; robots.txt disallows /admin and /checkout | 25 URLs, missing: none; robots: User-Agent: * | Allow: / | Disallow: /admin | Disallow: /checkout | Disallow: /cart | Sitemap: https://www.secretlife.lk/sitemap.xml |  |
| ✅ Pass | Images have alt text (decorative ones use alt="") | every <img> on every page has an alt attribute |
| ✅ Pass | axe-core: no accessibility violations on any page (desktop and mobile) | 0 violations across 32 pages × 2 viewports |
| ✅ Pass | Focus states are visible | button:outline, button:outline, a:outline, button:outline, button:outline, button:outline, a:outline, a:outline, a:outline, a:outline, a:outline, a:outline |
| ✅ Pass | Modals close with Esc (admin drawer, size guide, lightbox, cart drawer) | cart drawer closed by Esc=true (inert when closed=true); size guide, lightbox and admin drawers verified above |
| ✅ Pass | No horizontal scrolling at 390px; tap targets at least 40px; no text overflowing its box | horizontal scroll: none; small tap targets: none; text overflow: none |

## Fixes made

### Functional bugs (things that did not work)

| Problem | Fix | Files |
|---|---|---|
| Every page declared the **home page as its canonical URL**: the root layout set `canonical: "/"`, and every page inherited it. Search engines would have treated all products as duplicates of the home page. | Removed the root canonical. Each page now sets its own canonical. | `app/layout.tsx`, `app/(store)/page.tsx`, `app/(store)/pages/[slug]/page.tsx`, `app/(store)/products/[slug]/page.tsx`, `app/(store)/collections/[slug]/page.tsx` |
| Collection **Sort** dropdown did nothing. | Sorting now works on the client: featured, price low to high, price high to low, newest. There is also a product count and an empty state. | `components/store/CollectionGrid.tsx` (new), `app/(store)/collections/[slug]/page.tsx` |
| Checkout Review **"Photos" row counted slots, not uploaded photos**. | It now counts the photos actually uploaded. | `app/(checkout)/checkout/page.tsx` |
| Email and mobile had **no format validation**. | Added email and Sri Lankan mobile (07X XXX XXXX) checks. Errors show inline and the page scrolls to the first one. | `app/(checkout)/checkout/page.tsx` |
| Needed-by date accepted past dates. | Added `min` = today. The Express suggestion turns into a confirmation once Express is added. | `app/(checkout)/checkout/page.tsx` |
| Footer **newsletter form reloaded the page**. | It is now a client form that shows a thank-you message. | `components/store/NewsletterForm.tsx` (new), `components/store/Footer.tsx` |
| Admin **"Download all" downloaded only the first photo**. | It now downloads every photo with an order/item/photo filename. The lightbox also gets a "Download original" button. | `app/admin/orders/OrdersBoard.tsx` |
| Occasions page said "drag to reorder", but **drag wasn't implemented**. | Added Move up / Move down buttons, which also work by keyboard. | `app/admin/categories/page.tsx` |
| **Size preview was distorted**: width and height used different scales. | Both now use one scale. | `app/admin/options/page.tsx` |
| Admin overview **pipeline cards and deadlines didn't link anywhere**. | They now link to `/admin/orders?stage=…`. The orders page reads `stage` on the server, which also removed a set-state-in-effect lint error. | `app/admin/page.tsx`, `app/admin/orders/page.tsx`, `app/admin/orders/OrdersBoard.tsx` (moved from `page.tsx`) |
| React **duplicate-key error** on orders shipped to e.g. *Kandy, Kandy* (city = district). | Address lines use index keys. | `app/admin/orders/OrdersBoard.tsx` |
| Prices were upper-cased to **"RS 4,667.00"** inside upper-case buttons and bars, and "Rs" could wrap onto a different line from the amount. | Prices keep normal case. `formatRs` joins "Rs" and the amount with a non-breaking space. | `lib/data.ts`, `components/store/ProductConfigurator.tsx`, `components/store/AnnouncementBar.tsx` |
| Disabled buttons looked enabled. | Added disabled styles (dimmed, not-allowed cursor) to `.btn-primary`, `.abtn` and `.input`. | `app/globals.css` |
| On mobile the third wall-art card sat alone on its row, and the "How it works" `aria-labelledby` pointed at a missing id. | Hid the orphan card below `md` and fixed the ids. | `app/(store)/page.tsx`, `components/store/SectionHeading.tsx` |
| Info pages (`/pages/*`) were thin stubs. | Added real copy for how-it-works, size guide, photo tips, shipping and contact. Each page has its own description and canonical. | `app/(store)/pages/[slug]/page.tsx` |

### Accessibility and mobile

| Problem | Fix | Files |
|---|---|---|
| **Esc didn't close modals**, focus wasn't moved into dialogs or returned afterwards, and the page scrolled behind open dialogs. | New `useDismiss` hook: Esc to close, focus on open, scroll lock, and focus returns to the opener. It's used by the admin `Modal`/drawers, size guide, lightbox, cart drawer and mobile menu. | `components/useDismiss.ts` (new), `components/admin/ui.tsx`, `components/store/FrameSizeGuide.tsx`, `components/store/CartDrawer.tsx`, `components/store/Header.tsx`, `app/admin/orders/OrdersBoard.tsx` |
| Closed cart drawer was still reachable by Tab. | `inert` when closed; `role="dialog"`, `aria-modal`, labelled. | `components/store/CartDrawer.tsx` |
| Photo replace/remove buttons appeared **only on hover**, so they were unusable on phones and by keyboard. | Always visible on mobile, and on hover or focus on desktop. The file input is labelled and resets so the same file can be picked again. | `components/store/PhotoDropzone.tsx` |
| Text contrast failed WCAG AA on cream and white. | Darkened only the text shades (`blush.deep`, `sage.deep`, `stone-450`, neutral-600/700). **Brand colours #E8505B and #7FA86A are unchanged.** | `tailwind.config.ts`, many components |
| Many inputs had **no associated label**, in checkout and across the admin. | Every field is labelled. Errors use `aria-invalid` and `aria-describedby`. Size and colour pickers are radio groups. | `app/(checkout)/checkout/page.tsx`, `components/store/ProductConfigurator.tsx`, `app/admin/products/page.tsx`, `app/admin/categories/page.tsx`, `app/admin/options/page.tsx`, `app/admin/orders/OrdersBoard.tsx` |
| No visible keyboard focus. | Added a global `:focus-visible` outline, plus a reduced-motion rule. | `app/globals.css` |
| **Tap targets under 40px**: footer links, breadcrumbs, accordions, sort, Size guide, View all, admin inputs, buttons, tabs, toggles, move buttons, colour swatches, phone links. | All are now at least 40px. Toggles keep their 24px look inside a 40px hit area. | `app/globals.css`, `components/store/*`, `components/admin/*`, `app/(store)/products/[slug]/page.tsx`, `app/(checkout)/layout.tsx`, `app/admin/**` |
| **Admin pages scrolled sideways at 390px**: tables were clipped, and an `sr-only` span escaped its scroll box. | Tables scroll inside their card (`relative overflow-x-auto`) and grid children use `min-w-0`. On Sizes & Frames, colour rows wrap so names aren't cut off. | `app/admin/page.tsx`, `app/admin/products/page.tsx`, `app/admin/categories/page.tsx`, `app/admin/options/page.tsx` |
| axe: logo link's name didn't match its visible text. Announcement bar, WhatsApp button and admin header sat outside any landmark. Pipeline links had mismatched labels. | Logo uses `sr-only` text with the lockup `aria-hidden`. Added a `section`/`aside`/`header` landmark for each. Pipeline links use visible text plus `sr-only` "orders". | `components/store/Logo.tsx`, `components/store/AnnouncementBar.tsx`, `components/store/WhatsAppButton.tsx`, `app/admin/layout.tsx`, `app/admin/page.tsx` |
| Announcement bar rotated forever and was hard to tap. | 40px arrows. It pauses on hover or focus and announces only changes the visitor made. | `components/store/AnnouncementBar.tsx` |

### SEO and tooling

- `metadata` with canonical on the home page.
- Product meta descriptions are cut at a word boundary.
- Visible breadcrumb is an `<ol>` with `aria-current`. It matches the BreadcrumbList JSON-LD, and Product JSON-LD uses an LKR AggregateOffer.
- The success page is `noindex`. Admin pages were already `noindex`.
- Product-card images use `loading="eager"` for the first row instead of `preload`. The Next 16 docs say `preload` is for a single known LCP image, so the grid stopped getting "preloaded but not used" warnings.
- ESLint and TypeScript ignore the reference copy (`SecretLife-Frames-UI/`) and `validation/`.
- Files: `app/(store)/page.tsx`, `app/(store)/products/[slug]/page.tsx`, `app/(checkout)/checkout/success/page.tsx`, `components/store/ProductCard.tsx`, `components/store/CollectionGrid.tsx`, `eslint.config.mjs`, `tsconfig.json`

## Lighthouse

All runs: Lighthouse 12, default simulated throttling, local `next start`.

| Page | Form factor | Before (`c095ec8`) Perf / A11y / BP / SEO | After (`c84abf8`) Perf / A11y / BP / SEO |
|---|---|---|---|
| Home `/` | Desktop | 87 / 96 / 100 / 100 | 85 / **100** / 100 / 100 |
| Home `/` | Mobile | 60 / 96 / 100 / 100 | 60 / **100** / 100 / 100 |
| Product `/products/classic-photo-frame` | Desktop | 72 / 92 / 100 / 100 | 73 / **100** / 100 / 100 |
| Product `/products/classic-photo-frame` | Mobile | 59 / **89** / 100 / 100 | 58 / **100** / 100 / 100 |

**How to read the performance column:**
- Each before and after figure is the median of 3 runs, and both were measured back-to-back on the same machine under the same load, so the two columns compare fairly.
- The machine was busy during these runs: Lighthouse's CPU benchmark index was about 850.
- An earlier "before" run on a quiet machine (benchmark index about 1590) scored 83 / 85 / 96 / 81 for performance. On that quiet run accessibility was 96 / 96 / 92 / **89**, with mobile product below the 90 target. Best Practices and SEO were 100.
- The performance difference between runs is all Total Blocking Time caused by machine load. The JavaScript evaluated is the same (about 0.9s).
- LCP is about 3.8s on simulated mobile in both columns. Most of it is the placeholder SVG hero and gallery images, which I left alone as instructed. Real compressed photos will change this, so performance should be re-measured once the client's photography is in.

## Remaining issues

1. **One benign console warning in production, in one navigation order only.** Going from a product page straight to a collection page can log *"…f-couple-oak.svg&w=384 was preloaded but not used"*.
   - React 19 preloads eager images. Chrome already has the larger w=750 copy cached from the product page, so it uses that one instead.
   - A fresh visit to the collection logs nothing.
   - It is a warning, not an error, and doesn't affect users.
2. **HEIC photos can't be previewed.** The upload accepts `.heic` (common from iPhones), but Chrome and Firefox can't display HEIC. The upload succeeds, but its thumbnail is blank. A real build needs server-side conversion, or the UI should say "preview not available".
3. **The cart is in memory.** A full page reload empties it. This is expected for a prototype; a real build would persist it (localStorage or server).
4. **Admin edits don't reach the storefront.** Changing a price in Sizes & Frames doesn't change the store, because both read separate mock data. This is expected without a backend.
5. **Deadline maths uses a fixed mock "today" of 6 December 2026** (`daysUntil`), so the urgency colours stay stable in the demo. Switch to the real date when connected to real orders.
6. **Marketing copy uses rounded amounts** ("Rs 12,000", "Rs 400"), while every computed price uses "Rs 1,234.00". This is deliberate for readability; change it if the client wants decimals everywhere.
7. **"Low resolution" warning uses file size (< 300 KB), not pixel size.** That's good enough for a prototype. A real check should read the image dimensions against the chosen frame size.
8. **Placeholders still to replace:**
   - the WhatsApp number (`wa.me/94770000000`), used in 4 places
   - the bank account details in checkout
   - the Facebook and Instagram URLs (they point to the site roots)
   - `SITE_URL` defaults to `https://www.secretlife.lk`; set `NEXT_PUBLIC_SITE_URL` if the domain differs
9. **Lighthouse performance** wasn't a stated target and wasn't tuned beyond image loading. See the note above.

## Open questions for the client

1. **Price list per size.**
   - Please confirm the default price for each size: Small, A4, Medium, A3, Large, Statement.
   - Confirm any per-product overrides.
   - Do frame colours cost extra (currently Natural Oak / Walnut +Rs 300, Antique Gold +Rs 600)?
2. **Delivery.**
   - Is the flat Rs 400 fee and free delivery from Rs 12,000 right island-wide?
   - Should Colombo, outstation and remote districts cost different amounts?
3. **Couriers.** Which couriers do you use? The prototype lists Koombiyo, Domex, Pronto, Prompt Xpress and Sri Lanka Post. Do you want tracking links per courier?
4. **Bank transfer details.** Please send the bank, branch, account name and account number to show at checkout, and say whether the slip upload is required before the order is accepted.
5. **Proof approval channel.** Can customers approve or request changes on the website (an approval link), or only on WhatsApp or email, with staff updating the order by hand as the prototype assumes?
6. **Revisions.** The site says "two revisions are free". What happens, and does it cost anything, after that?
7. **Photo uploads.**
   - What maximum file size per photo should we allow, and should HEIC be accepted?
   - What minimum resolution per frame size should trigger a "low resolution" warning?
8. **Turnaround.** Is "proof within 24 hours, printed in 2–3 days, delivered in 2–4 working days" accurate?
   - Is Express design (Rs 750, proof within 6 hours) offered every day?
   - We currently suggest it when the needed-by date is under 6 days away.
9. **Card payments.** Is PayHere the card gateway, and should cash on delivery be limited by order value or district?
10. **Contact details.** Please send the real WhatsApp number, Facebook and Instagram links, and business email.
11. **Gift wrapping and wall-mount kit.** Are Rs 450 and Rs 250 right? Is there a character limit for the handwritten gift-card message (currently 200)?
12. **Occasions.** Are Birthday, Anniversary, Graduation, Wedding, Baby & Family, Wall Art and For Someone Special the full list? Should Mother's/Father's Day or Valentine's appear seasonally?
13. **Newsletter.** Which email tool should the footer sign-up connect to, and do you need a consent checkbox?

## Screenshots

All in [`screenshots/`](screenshots/). Desktop is 1440×900 and mobile is 390×844; all are full-page captures.

| Screen | Desktop | Mobile |
|---|---|---|
| Home | `desktop-01-home.png` | `mobile-01-home.png` |
| Collection (Birthday) | `desktop-02-collection.png` | `mobile-02-collection.png` |
| Personalised product with photos uploaded | `desktop-03-product-personalised-photos.png` | `mobile-03-product-personalised-photos.png` |
| Cart drawer | `desktop-04-cart.png` | `mobile-04-cart.png` |
| Checkout step 1 (photos), plus the missing-photos error | `desktop-05-checkout-step1.png`, `desktop-05-checkout-step1-error.png` | `mobile-05-checkout-step1.png` |
| Checkout step 2 (delivery) | `desktop-06-checkout-step2.png` | `mobile-06-checkout-step2.png` |
| Checkout step 3 (payment) | `desktop-07-checkout-step3.png` | `mobile-07-checkout-step3.png` |
| Order confirmed | `desktop-08-success.png` | `mobile-08-success.png` |
| Admin overview | `desktop-09-admin-overview.png` | `mobile-09-admin-overview.png` |
| Admin order photo lightbox | `desktop-10-admin-orders-lightbox.png` | — |
| Admin orders: New, In design, Awaiting approval, Printing & framing, Shipped | `desktop-11-admin-orders-{1-new,2-design,3-approval,4-production,5-shipped}.png` | `mobile-11-admin-orders-{1-new,2-design,3-approval,4-production,5-shipped}.png` |
| Admin send-proof modal | `desktop-12-admin-send-proof.png` | — |
| Product edit drawer | `desktop-13-admin-product-edit.png` | `mobile-13-admin-product-edit.png` |
| Sizes & Frames | `desktop-14-admin-sizes-frames.png` | `mobile-14-admin-sizes-frames.png` |

Raw output from the final run: [`results.json`](results.json) (every check with evidence), [`pages.json`](pages.json) (per-page axe, tap-target, scroll and heading audit), [`console.json`](console.json) (every console message captured).
