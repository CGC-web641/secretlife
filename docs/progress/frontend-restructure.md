# Frontend restructure and frontend test safety net

**Branch:** `refactor/frontend-structure` → `dev` · **Date:** 2026-12-09 · **ADR:** [0004](../adr/0004-frontend-feature-structure.md)

This branch moves the UI into a feature-based layout. **Nothing a user sees or does changes**: tests written before the move, against the old code, still pass. The 14 screenshots from before the move match exactly; none were regenerated.

## Commits
1. `chore: normalise line endings to LF with .gitattributes`. Line endings only: 20 files renormalised.
2. `test(ui): add component tests and visual smoke baseline`. **Phase A:** tests and baseline screenshots, taken on the old structure.
3. `refactor(ui): move frontend files into the feature-based layout`. 24 renames done with `git mv`, nothing else, so `git log --follow` works on every moved file.
4. `refactor(ui): adopt feature-based frontend structure`. **Phase B:**
   - import updates and thin route pages
   - `lib/data.ts` split by owner
   - aliases, lint boundaries and docs

## Phase A: safety net (written against the old code)
**Component tests:** Vitest project `ui` (jsdom + Testing Library) in `tests/ui/`. 29 tests:

| Area | What is covered |
|---|---|
| ProductConfigurator (7) | <ul><li>Changing size updates the price</li><li>The colour surcharge is added</li><li>The discount applies to size + colour</li><li>Upload slots = `photoSlots` (1, 2, 4; none for wall art)</li><li>Add to cart stores size, colour, quantity and photos, then resets the form</li></ul> |
| PhotoDropzone (6) | <ul><li>Empty slot</li><li>An image is accepted and previewed</li><li>A non-image is ignored</li><li>Low-resolution warning</li><li>Remove</li><li>Replace</li></ul> |
| CartDrawer (5) | <ul><li>Quantity + and −</li><li>Remove, which shows the empty state</li><li>"Rs X away from free delivery" text and progress bar</li><li>Free delivery unlocked</li><li>Checkout link with the subtotal</li></ul> |
| Checkout page (4) | <ul><li>Load sample cart</li><li>Step 1 blocks Continue while 5 photos are missing</li><li>Step 1 moves on once all photos are uploaded</li><li>Step 2 shows "Required" errors through `aria-describedby`</li></ul> |
| Header (3) | <ul><li>Transparent at the top of the home page</li><li>Solid after scrolling</li><li>Solid and sticky on `/products/*`</li></ul> |
| Admin orders (3) | <ul><li>Tab counts</li><li>Switching tabs</li><li>"Mark as shipped" disabled until all 4 checklist steps are ticked</li></ul> |

**Visual smoke:** `tests/e2e/visual-smoke.spec.ts` (Playwright).
- **Pages:**
  - home
  - `/collections/anniversary`
  - `/products/classic-photo-frame`
  - `/checkout` with the sample cart
  - `/admin`
  - `/admin/orders`
  - `/admin/products`
- **Viewports:** desktop 1440 and mobile 390, so 14 screenshots in total.
- **Each test asserts:**
  - HTTP 200
  - no console errors or page errors
  - a full-page `toHaveScreenshot()` with `maxDiffPixelRatio: 0.01`
- **Keeping screenshots stable:**
  - The browser clock is frozen at 2026-12-06 10:00 +05:30 and timers are paused, so the rotating announcement bar stays still.
  - Animations are disabled and motion is reduced.
  - Lazy images are forced to load and fonts are awaited before each shot.

## Phase B: what moved
| From | To |
|---|---|
| `components/admin/Sidebar.tsx` | `components/layout/AdminSidebar.tsx` |
| `components/store/AnnouncementBar.tsx` | `components/layout/AnnouncementBar.tsx` |
| `components/store/Footer.tsx` | `components/layout/Footer.tsx` |
| `components/store/Header.tsx` | `components/layout/Header.tsx` |
| `components/store/WhatsAppButton.tsx` | `components/layout/WhatsAppButton.tsx` |
| `components/store/Logo.tsx` | `components/ui/Logo.tsx` |
| `components/store/SectionHeading.tsx` | `components/ui/SectionHeading.tsx` |
| `components/admin/ui.tsx` | `components/ui/admin.tsx` |
| `components/useDismiss.ts` | `components/ui/useDismiss.ts` |
| `components/store/CartDrawer.tsx` | `features/cart/components/CartDrawer.tsx` |
| `components/store/CartProvider.tsx` | `features/cart/components/CartProvider.tsx` |
| `app/admin/categories/page.tsx` | `features/catalog-admin/components/CategoriesManager.tsx` |
| `app/admin/options/page.tsx` | `features/catalog-admin/components/OptionsManager.tsx` |
| `app/admin/products/page.tsx` | `features/catalog-admin/components/ProductsManager.tsx` |
| `components/store/CollectionGrid.tsx` | `features/catalog/components/CollectionGrid.tsx` |
| `components/store/FrameSizeGuide.tsx` | `features/catalog/components/FrameSizeGuide.tsx` |
| `components/store/ProductCard.tsx` | `features/catalog/components/ProductCard.tsx` |
| `components/store/ProductGallery.tsx` | `features/catalog/components/ProductGallery.tsx` |
| `lib/data.ts` | `features/catalog/data.ts` (+ new `features/orders/data.ts`, `features/cart/delivery.ts`, `lib/format.ts`, `lib/site.ts`) |
| `app/(checkout)/checkout/page.tsx` | `features/checkout/components/CheckoutFlow.tsx` |
| `components/store/ProductConfigurator.tsx` | `features/configurator/components/ProductConfigurator.tsx` |
| `components/store/NewsletterForm.tsx` | `features/newsletter/components/NewsletterForm.tsx` |
| `app/admin/orders/OrdersBoard.tsx` | `features/orders/components/OrdersBoard.tsx` |
| `components/store/PhotoDropzone.tsx` | `features/uploads/components/PhotoDropzone.tsx` |

**What else changed in Phase B:**
- **New route files.** Four thin route pages replace the moved client screens: checkout, admin products, categories and options. Each feature also gets an `index.ts`.
- **New type file.** `UploadedPhoto` moved to `features/uploads/types.ts`.
- **Lint and cycle checks:**
  - **Import direction:** `eslint-plugin-boundaries` now enforces `app → components/layout → features → components/ui → lib`.
  - **Banned imports:** deep `@/features/x/y` imports and `@/server/**` imports from client-safe folders.
  - **Cycles:** `madge` now also scans `app features components lib`.
  - **Verified:** four probe files with deliberate violations were each reported, then deleted.
- **Config:**
  - `tsconfig` gets explicit `@/features/*` and `@/components/*` aliases.
  - **Tailwind now scans `features/**`.** Without this, styles used only in features would silently disappear.
- **Docs:**
  - CLAUDE.md: new Frontend Rules "Applies to" paths and a structure bullet; the payment and compliance rules now also apply to `features/checkout/**` and `features/uploads/**`; new test commands.
  - Architecture §4 folder tree.
  - README mock-data path.
  - ADR 0004.

## Phase C: verification
| Gate | Result |
|---|---|
| `npm run check` (typecheck, lint, madge, tests + coverage) | ✅ green |
| `npm run build` | ✅ 37/37 pages generated |
| `npm run test:e2e -- visual-smoke` against the **Phase A baselines, not updated** | ✅ 14/14 |
| `npm run preview` (OpenNext on local Workers) | ✅ 14 storefront/admin pages + sitemap and robots load with 200; unknown path gives 404 |

**Test counts:**

| Suite | Passed | Skipped |
|---|---|---|
| unit | 150 | 0 |
| int | 30 | 5 |
| route | 9 | 0 |
| ui | 29 | 0 |
| e2e (visual-smoke) | 14 | 0 |

The 5 skipped int tests are the R2 `StorageAdapter` contract tests. They skip without R2 credentials; this was already the case before this branch.

**Coverage** (scope: `server/**` and `shared/**`, unchanged by this branch):

| Metric | Coverage |
|---|---|
| Lines | 98.92% |
| Statements | 97.41% |
| Branches | 93.77% |
| Functions | 97.46% |

UI code isn't in the coverage scope; the ui and e2e suites guard it instead.

**Phase A tests after the move:** only their `import` lines changed. Checked with `git diff tests/`: no changed line other than imports.

## Deviations and notes
- **There is no `.claude/rules/frontend.md`.** The rules were merged into CLAUDE.md earlier, so the Frontend Rules section there was updated instead.
- **The ADR is 0004, not 0002.** 0002 already holds the composition-root decision.
- **The restructure prompt wasn't available.** The layout was designed from the task summary. ADR 0004 records each choice, including:
  - the separate `configurator` feature, which avoids a `catalog ⇄ cart` cycle
  - `components/layout` being allowed to import features (the header shows the cart count)
  - server-rendered pages keeping their markup in `app/` for SEO
- **New in this branch:**
  - the `test:ui` and `test:e2e` scripts, `playwright.config.ts`, and Playwright output ignored in `.gitignore`
  - dev dependencies, approved for this task: `jsdom`, `@testing-library/react`, `@testing-library/dom` (a required peer of the React library), `@testing-library/user-event`, `@playwright/test`
- **`package-lock.json` is git-ignored by the existing `.gitignore`,** so dependency versions aren't locked in the repo. Recommend tracking it; this needs your decision.
- **Baselines are Windows screenshots** (`*-win32.png`, generated locally). Font rendering differs by OS, so a Linux CI job will need its own baselines: generate them once in CI, or run e2e in the Playwright Docker image.
- **`test:e2e` serves the last build.** It runs against `next start`, so run `npm run build` first.
- **`/api/health` returns 500 in local preview.** This happens because no local `DATABASE_URL` binding is set. The secrets files were not read, per CLAUDE.md. This is the existing backend health check and isn't affected by this branch.
- **`formatRs` stays in `lib/format.ts`.** The mock data is in whole rupees, while `shared/format.ts#formatLkr` takes cents. Swapping now would change output. Switch when the features read server prices.
- **No new routes or server actions,** so `docs/routes.md` is unchanged.

## TODOs
- `TODO(client)`: track `package-lock.json` in git?
- Add Linux visual baselines when CI gets an e2e job.
- Replace `features/catalog/data.ts` and `features/orders/data.ts` with service data as the catalog and orders modules land.

## Storefront refresh (2026-12-19, ADR 0028)
New palette, fonts, wordmark, header, footer and home page, applied to every storefront page. The header's search button now works: it opens a name search that leads to `/search`. Data reads, routes and the menu's category list are unchanged; the home view gained `topOffer` and lost the two product lists it no longer shows.

## Client review fixes (2026-12-20, ADR 0029)
- **Admin:** payment slips show on bank-transfer orders. Settings has a Home page section (special offers banner, customer feedback).
- **Fixed:** saved social links read back as empty, because the stored `null`s failed their own schema. The WhatsApp number and social links were hard-coded in the footer and five pages.
- **Storefront:** 4:5 occasion covers with the name on the picture, customer feedback, our story, new promise strip, pill newsletter field, `whatsapp` colour token.
- No new routes, server actions, tables or dependencies.

## Newsletter, marketing emails and top banners (2026-12-20, ADR 0030)
- **Subscribe works:** double opt-in through Resend, unsubscribe links and one-click unsubscribe. Turnstile loads when someone uses the form; at most 30 sign-ups a day. New module `server/modules/marketing`, migration `0012`, job `campaign-emails`.
- **Admin → Emails:** the owner writes, tests, sends and stops special-offer and new-arrival emails. The daily limit is in Settings → Notifications.
- **Settings → Home page → Top banners:** upload one or many, describe, order, optional phone picture. The storefront shows them as a carousel with a thin tint and dots at the bottom right.
- **Settings → Home page → Pop-up** (ADR 0031): new arrivals or special offers over the home page. It shows up to 9 products by itself, or the owner's picture, once per visitor until there is something new.

## Categories and wall art stock (2026-12-21, ADR 0032)
- **Home page:** a "Shop wall art" section between How it works and Special offers, in the same design as "Shop by occasion". The header shows Wall Art as one link.
- **Admin → Categories** (was Occasions): two tables, Occasion and Wall Art, each with its own subcategories. The product form asks for the category, then its subcategories.
- **Wall art stock:** the owner sets the quantity and the In stock / Sold out label separately. Sold-out products can be added to the cart but not checked out. Migration `0013_wall_art_stock`.
- No new routes, server actions or dependencies. The demo seed has three wall art subcategories instead of one "Wall Art" category.

## Orders take stock, and Ready to ship (2026-12-21, ADR 0033)
- **Stock:** placing an order lowers the wall art quantity, and nobody can order more than is left. Cancelled and unpaid orders give it back. At 0 the shop shows "Sold out". Migration `0014_orders_take_stock`.
- **Ready to ship:** a button on finished orders. The order moves to a new `ready_to_ship` stage and the customer is emailed that it goes to the courier within 2–3 days. New action `markOrderReadyAction`.

## Centred card rows (2026-12-22)
- A row of occasion, wall art or product cards that isn't full now sits in the middle instead of on the left. One change to `.picture-grid`, so it covers the home page, collections, search and related products. Card sizes are the same.

## Frame types and one panel per item (2026-12-23, ADR 0034)
- **Admin → Sizes & Frames → Frame types:** name, description, a price for each size (empty = not offered), active. New action `saveFrameTypeAction`. The product form has a "Frame types offered" section, like colours, showing the price range at the product's sizes.
- **Product page:** a frame type picker under the colour, showing only the types priced at the chosen size; the first one is preselected and its price added. Choosing a quantity of 2 or more shows Item 1…N, each with its own size, colour, frame type and photos. Personalised items go into the cart as separate lines; identical wall art stays one line.
- **Pricing:** size + colour + frame type, discount over the sum. The server re-prices at checkout and refuses a missing or wrong-size type. The From price includes the cheapest type.
- **Everywhere an item is listed** (cart, checkout, order pages, receipt, proof page, admin order) the frame type follows the colour.
- Migration `0015_frame_types` (three tables, `order_items.frame_type_name`). No new dependencies.
- TODO(client): confirm the discount also applies to the frame type; add the real frame types and prices.
- **Several items in one checkout (checked 2026-12-23):** the customer pays once and staff get one order. Each item stays its own order line, in cart order, with its own size, colour, frame type, photos and text. Admin numbers the items ("Item 2 of 3") to match the photo file names (`SL…_item2_photo1.jpg`). Covered by `createOrder.multi-item.int.test.ts` and new checkout and orders page UI tests.

## Christmas snow and greeting (2026-12-24, ADR 0035)
- Snow falls on every storefront page (not checkout or admin) until the end of 28 December, Sri Lanka time, with a "Stop snow" button. It is left out for visitors who ask for reduced motion.
- A "Happy Christmas!" message pops up once per visitor. The home page pop-up waits until it is closed.
- Both switch off by themselves after 28 December. No routes, tables or dependencies. Removed 2027-01-01 (ADR 0039).
- **2026-12-25:** the greeting never opened on the live site: the always-present (closed) cart drawer counted as an open dialog, so it waited forever. The home page pop-up was blocked the same way. Fixed in `components/ui/page-busy.ts` (inert dialogs don't count), with tests that render the cart drawer like a real page. The greeting is now the designer's "Merry Christmas" pop-up (native `<dialog>`, `public/christmas/*.svg`), checked at 390, 768 and 1440 px. It keeps the 24–28 December window; the designer's README said 24–26.

## Product reviews and customer bans (2026-12-26, ADR 0036)
- **Product page → Reviews:** the average, how many reviews have each number of stars, and the newest 20 reviews, each with a "Verified buyer" badge when the author bought it. Any signed-in customer with a verified email can rate with one tap (1–5 stars, each with a word: Poor … Excellent) and add words if they like. One review per product; posting again updates it. Signed-out visitors get a "Sign in" link that brings them back. The Product JSON-LD gets `aggregateRating` when there are reviews.
- **Admin → Reviews** (owner only): every review, newest first, filtered by status and stars, with Hide / Show again (audited). The studio inbox gets an email for each new review (star count and a link only).
- **Ban a customer** (Admin → Customers → a customer): it replaces "Disable account" and needs a reason, which only staff see. A banned customer is signed out, can't sign in, order or review, their reviews leave the shop, and their email can't sign up again. "Lift ban" undoes it. Lists show the status as "banned".
- Account deletion (self-service and by the owner) deletes the customer's reviews; the data export includes them.
- New module `server/modules/reviews`, migration `0016_product_reviews` (table `product_reviews`, column `customers.ban_reason`), actions `reviews.mine`, `reviews.save`, `reviews.set_hidden`. No new dependencies.
- **Before deploying:** run migration 0016 on the Neon branch the build uses (`pre-release-2026-12-18`) and on `dev`.
- TODO(client): whether to block by IP or phone as well as by account (not built: shared mobile IPs); review rules in the Terms.

## New arrivals: up to 8, in balanced rows (2026-12-27)

- The home page now shows up to 8 new arrivals (`HOME_NEW_ARRIVALS` in `shared/catalog.ts`, fetched in `server/http/catalog-pages.ts`), was 4.
- `balancedColumns(count)` picks the cards per row from tablet up so the last row is never a lone card: 5 → 3 + 2, 6 → 3 + 3, 7 → 4 + 3, 8 → 4 + 4, 1–4 on one row. Three across uses the new `.picture-grid-3` modifier in `app/globals.css`; the short row stays centred as before.
- `ProductCard` takes `columns` so its image `sizes` hint matches the wider three-across cards.
- Phones keep two across (5 → 2 + 2 + 1, centred).
- Tests: `shared/__tests__/balanced-columns.unit.test.ts`.

## Product page: reviews below "You may also like" (2026-12-28)

- At the owner's request, the Reviews section now comes last on the product page, after the related products. Only the order and spacing changed (`app/(store)/products/[slug]/page.tsx`, `features/reviews/components/ProductReviews.tsx`).

## CSP: uploads failed after in-app navigation (2026-12-28, ADR 0038)

- With `csp_enforce` on, a photo upload on a product page failed when the shopper had arrived from the home page, and worked after a reload: the browser kept the home page's CSP, which had no R2 (ADR 0022 had flagged this).
- `policyFor()` now gives every shop page R2, PayHere `form-action` (when card payments are on) and Turnstile, and every admin page R2 and Turnstile. R2 stays the exact account host. Script rules (nonce or not) are unchanged.
- Tests: `server/http/__tests__/middleware.csp.route.test.ts` (every shop and admin page; no PayHere in admin; none while card payments are disabled; no wildcard).

## New Year greeting, Christmas removed (2027-01-01, ADR 0039)

- The designer's "Happy New Year" pop-up with fireworks shows once per visitor on storefront pages, 1–7 January 2027, Sri Lanka time, then switches itself off. Fireworks run for 12 seconds, stop on close, and are left out for visitors who ask for reduced motion.
- The Christmas snow, greeting, pictures and tests are deleted.
- Tests: `tests/ui/new-year.ui.test.tsx`. No routes, tables, dependencies or CSP changes.
- TODO: remove `features/seasonal` and `public/new-year` after 7 January.
