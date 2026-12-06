# Prompt for Claude Code: validate and polish the Secret Life UI

Paste everything below the line into Claude Code, running from the unzipped project folder.

---

You are working on **Secret Life** ("The place of secret hearts"), a Sri Lankan e-commerce site. This folder holds a **UI-only prototype** built with Next.js 15 (App Router), React 19, TypeScript and Tailwind CSS 3. All data is mock data in `lib/data.ts`. Read `README.md` first.

## The business
The client sells **personalised photo frames** and **wall art**:
1. A customer picks a frame product (Birthday, Anniversary, Graduation, Wedding, Baby & Family…), a frame size and a frame colour.
2. They **upload their own photos** and enter text such as names, a date, a message or a title.
3. The studio **edits/designs** the photos and sends the customer a **digital proof** on WhatsApp or email.
4. After the customer approves, the studio **prints, frames and ships** island-wide in Sri Lanka.
5. The studio also sells ready-made **wall art**, which needs no photos.

**Design reference:**
- https://www.yarnndarn.lk: overall theme and layout, minimal editorial style, letter-spaced uppercase type, transparent header over the home hero, two-column product page.
- https://suwada.lk: "Shop by Occasion" row, gift finder, promise strip, gift wrapping.

**Brand:** the Secret Life Facebook logo. Black "SECRET" block, outlined "LIFE", coral-pink hearts (`#E8505B`), sage-green leaves (`#7FA86A`). Fonts: Jost (UI), Poiret One (logo), Cormorant Garamond italic (editorial headings).

## Your job
**Validate the UI against the requirements below, fix every bug and visual problem you find, and polish it.** Do **not** build a backend, add a database, add authentication or integrate payments. This phase is UI only. Keep the existing stack and file structure, and don't add new UI libraries.

### 1. Set up and check the build
```bash
npm install
npx tsc --noEmit
npm run lint      # if ESLint prompts for setup, choose "Strict" and fix what it reports
npm run build
npm run dev
```
Fix every type error, lint error and build error.

### 2. Walk through every page in a real browser
Use Playwright (`npx playwright install chromium` if needed) or the browser tools you have. Check each page at **desktop 1440×900** and **mobile 390×844**. Save screenshots to `./validation/screenshots/`. Watch the browser console: there should be **no errors or hydration warnings**.

### 3. Requirements checklist (each must pass)

**Storefront**
- [ ] **Header and announcement bar.** The announcement bar rotates its messages. On the home page the header is transparent over the hero and turns solid white when you scroll. **On every other page, including product pages, the header is solid and visible from the top.** This was a bug on Yarn & Darn and must not happen here.
- [ ] **Navigation.** The main menu contains: New Arrivals, Birthday, Anniversary, Graduation, Wedding, Wall Art, Special Offers. The mobile hamburger menu works.
- [ ] **Home page sections, in order:** hero with "Create your frame" and "Shop wall art" buttons → occasion pill row → **Shop by Occasion** grid → **How it works** (4 steps) → **New Arrivals** → **Special Offers** banner with products → **Wall Art** → gift finder → brand story → promise strip → footer. There must be **no Best Sellers section**, because the shop is new.
- [ ] **Product cards.** They show the "From" price, a −% badge when on offer, a NEW badge, and an "Add your photo / Add N photos" tag on personalised items. The second image shows on hover.
- [ ] **Product page (personalised).**
  - Selecting a size updates the price, and the frame-colour extra charge is added.
  - The to-scale **Size guide** modal opens and closes.
  - The number of **photo upload slots** equals the product's `photoSlots`. Drag-and-drop and click-to-upload both work, a preview appears, and replace/remove both work.
  - The text fields match the product's `textFields`. The designer-notes field is present.
  - The "proof before printing" note is shown.
  - Add to cart opens the cart drawer.
- [ ] **Product page (wall art).** No personalisation box is shown.
- [ ] **Product page (all products).**
  - A **"You may also like"** related-products row appears at the bottom.
  - **No Koko or Mintpay instalment widget** anywhere.
  - The breadcrumb is correct.
- [ ] **Cart drawer.**
  - Shows the size and colour, photo thumbnails, and an "Add at checkout" warning when photos are missing.
  - Quantity change and remove both work.
  - Shows a progress bar towards free delivery at Rs 12,000.
  - The Checkout button goes to `/checkout`.
- [ ] **Checkout step 1 — Photos & details.**
  - Every personalised item shows its upload slots and text fields. Wall art shows "no photos needed".
  - You cannot continue while photos are missing: a clear error appears and the item is highlighted.
  - There is a choice to receive the proof by WhatsApp or email.
- [ ] **Checkout step 2 — Delivery.**
  - Required fields are validated: email, mobile, first name, address, city.
  - District dropdown lists all 25 districts of Sri Lanka.
  - Occasion and needed-by date fields are present. A warning that suggests Express design appears when the date is less than 6 days away.
  - The extras (gift wrap with a card message, express design, wall-mount kit) update the summary total.
- [ ] **Checkout step 3 — Payment.**
  - The review rows have working "Change" links.
  - Card (PayHere), cash on delivery, and bank transfer (with bank details and payment-slip upload) are all selectable.
  - The terms checkbox must be ticked before the order can be placed.
  - Placing the order goes to `/checkout/success`.
- [ ] **Order summary (all checkout steps).** The sidebar stays correct on every step: items, photo status, subtotal, extras, shipping (Rs 400, free over Rs 12,000) and total in LKR.
- [ ] **Empty cart at `/checkout`.** Shows "Load sample cart", which works.
- [ ] **Prices** everywhere are formatted as `Rs 1,234.00`.

**Vendor portal (`/admin`)**
- [ ] **Sidebar:** Overview, Orders, Frames & Wall Art, Occasions, Sizes & Frames. On mobile, the top tab bar works.
- [ ] **Overview:** KPI cards, the 5-stage pipeline (each card links to `/admin/orders?stage=…` and opens that tab), the occasion-deadline table with urgency colours, latest customer uploads, and the 7-day sales chart.
- [ ] **Orders, tabs:** New → In design → Awaiting approval → Printing & framing → Shipped, with counts. Orders are sorted by needed-by date.
- [ ] **Orders, each card shows:**
  - the items
  - the **customer photos**: clicking one opens a lightbox with "Download original"
  - the personalisation text and designer notes
  - the gift message
  - add-on badges
  - the needed-by badge (red at 3 days or less, amber at 6 or less)
  - the payment type
  - the shipping details, with Copy and WhatsApp buttons
- [ ] **Orders, stage actions:**
  - Start design.
  - Upload & send proof: the modal has a proof upload and a message.
  - Customer approved, or Changes requested: the modal records a note and increases the revision count.
  - The production checklist must be fully ticked before "Mark as shipped" is enabled.
  - Ship: courier and tracking number.
  - Each action moves the order to the correct tab.
- [ ] **Frames & Wall Art:**
  - Tabs, search and an occasion filter.
  - The edit drawer switches product type (personalised or wall art). The photos-required count and text-field checkboxes appear for personalised products only.
  - The occasions multi-select, images, per-size price table, frame colours, special-offer toggle with percentage, and SEO preview all work.
- [ ] **Occasions:** visibility and home-page toggles work; the add/edit drawer works.
- [ ] **Sizes & Frames:**
  - Frame sizes can be edited, and the size preview rectangle updates.
  - Frame colours have a colour picker and an extra charge.
  - Checkout extras can be edited.
- [ ] **Admin is hidden from search:** `/admin` pages have `noindex`.

**SEO and quality**
- [ ] Every store page has a unique `<title>` and meta description, and its `<h1>` comes before any `<h2>`.
- [ ] Product pages output valid `Product` JSON-LD (`AggregateOffer` in LKR) and `BreadcrumbList` JSON-LD. Check by fetching the page and parsing the JSON.
- [ ] `/sitemap.xml` lists every product, collection and info page. `/robots.txt` disallows `/admin` and `/checkout`.
- [ ] Accessibility:
  - All images have `alt` text; decorative ones use an empty `alt=""`.
  - Buttons have accessible names, and form inputs have labels.
  - Focus states are visible.
  - Modals close with **Esc**. This is currently missing: add it to `components/admin/ui.tsx`, the size guide, the lightbox and the cart drawer.
- [ ] Run Lighthouse on `/` and on one product page (`npx lighthouse http://localhost:3000 --preset=desktop --output=json`, or Chrome DevTools). Aim for **SEO ≥ 95, Accessibility ≥ 90, Best Practices ≥ 90**, and fix what is reasonable.
- [ ] No horizontal scrolling at 390px wide. Tap targets are at least 40px. Text never overflows its card.

### 4. Polish, keeping the existing look
- Keep the yarnndarn.lk feel: lots of white space, `tracking-[0.18em]`+ uppercase labels, thin borders, no rounded corners on the storefront.
- Check that the colours stay consistent with the brand palette.
- Fix any layout problems you notice, such as awkward wrapping, misaligned grids, an orphaned last card in a row, or a sticky sidebar overlapping content.

### 5. Rules
- UI only: keep mock data and client-side state. Don't add a backend, database, auth, payment SDK or analytics.
- Do not reintroduce Koko or Mintpay.
- Do not add a Best Sellers section.
- Leave the placeholder SVGs as they are; real photos come later.
- Keep commits small and descriptive if this is a git repo (`git init` first if it isn't).

### 6. When you finish, give me
1. `validation/REPORT.md` containing:
   - a **pass/fail table** for every checklist item above
   - what you fixed, with the files changed
   - Lighthouse scores before and after
   - remaining issues
   - a short list of **open questions for the client**, for example: price list per size, which couriers they use, bank details, whether customers can approve proofs on the website or only on WhatsApp, and the maximum photo file size.
2. Screenshots in `validation/screenshots/` (desktop and mobile) of: home, a collection page, a personalised product page with photos uploaded, the cart, all 3 checkout steps, the success page, admin overview, admin orders in each stage, the product edit drawer, and Sizes & Frames.
3. A one-paragraph summary in the chat.
