# API routes and server actions

Every endpoint follows the API contract in `APP_SECURITY_GUIDELINES.md` (API-1…API-12). Add a row whenever you add a route or server action.

## Edge budgets and Turnstile (prompt 17, ADR 0023)

Before anything else, every server action and route handler passes the **edge limiter** (Workers Rate Limiting bindings, keyed by `CF-Connecting-IP`; guide §10.2). A rejection is `429` with `Retry-After: 60`, and is counted rather than logged.

| Group | Budget | Used by |
|---|---|---|
| `auth` | 10 / min per IP | sign-up, login, code checks and resends, password reset and change, email change, all staff sign-in steps |
| `write` | 20 / min per IP | create order, payment retry, bank slip, upload sign |
| `api` | 100 / min per IP | **default** for every other action and route |
| `report` | 30 / min per IP | `POST /api/csp-report` |
| `exempt` | none | only `POST /api/payhere/notify` (md5sig) and `POST /api/cron/[job]` (bearer secret) |

**Turnstile** (`human: true`, verified in `runAction` before the session lookup and any query; failure → `HUMAN_CHECK_FAILED`): customer `registerAction`, `loginAction`, `resendVerifyCodeAction`, `resendResetCodeAction`, `requestPasswordResetAction`, `subscribeAction`; staff `loginAction`, `requestPasswordResetAction`. Never on checkout.

The per-route "Rate limit" columns below list the **extra** Postgres counters that run after the edge budget.

| Method | Path | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| POST | `/api/csp-report` | public (browsers report anonymously) | no (browsers send no usable origin) | edge `report` | 8 KiB (413) | `no-store` | `application/reports+json`, `application/csp-report` or `application/json`; other types 415, bad JSON 400. Stores cleaned, deduplicated directive/URL pairs (no query strings or tokens) and alerts the owner once per new directive. 204. GET, PUT, PATCH and DELETE answer 405. |

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| GET | `/api/health` | public | n/a (read) | edge `api` (100/min per IP) | none | `private, no-store` | `{ status, checks: { database }, time }`; 200 ok, 503 degraded. Built with `handleRoute`. |

## Staff auth (prompt 03)

All server actions go through `performAction` (`server/http/action.ts`): same-origin check, 16 KiB body limit, strict Zod schema, actor from the `__Host-sl_session` cookie, `{ ok:false }` errors with no internals, one log line per failure. Responses are RSC payloads, never cached.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| ACTION | `loginAction` (`/admin/login`) | public (password) | yes | 5 / 15 min per email+IP; 20 / h per IP; owner alert at 10 failures / h per account | 16 KiB | no-store | Sets a 15-min password-only session; redirects to `/admin/2fa` or `/admin/2fa/setup`. Same message for every failure. |
| ACTION | `verifyTotpAction` (`/admin/2fa`) | password-only session | yes | 5 wrong codes per session, then the session is revoked | 16 KiB | no-store | ±1 step, no replay. Rotates the session id. |
| ACTION | `verifyRecoveryCodeAction` (`/admin/2fa`) | password-only session | yes | shares the 5-attempt counter | 16 KiB | no-store | Each code works once. |
| ACTION | `confirmEnrolmentAction` (`/admin/2fa/setup`) | password-only session, 2FA off | yes | shares the 5-attempt counter | 16 KiB | no-store | Returns 10 recovery codes once. Rotates the session id. |
| ACTION | `acceptInviteAction` (`/admin/invite/[token]`) | invite token (48 h, single use) | yes | token entropy (256 bit) | 16 KiB | no-store | 404 unknown, 410 expired/used. Then 2FA setup. |
| ACTION | `requestPasswordResetAction` (`/admin/forgot-password`) | public | yes | 10 / h per IP; 3 / h per email | 16 KiB | no-store | Same answer whether or not the account exists. |
| ACTION | `resetPasswordAction` (`/admin/reset/[token]`) | reset token (30 min, single use) | yes | token entropy | 16 KiB | no-store | Revokes every session. |
| ACTION | `logoutAction` (admin header) | public (cookie) | yes | none | 16 KiB | no-store | Idempotent; clears the cookie. |
| ACTION | `logoutAllAction` (`/admin/settings/security`) | staff | yes | none | 16 KiB | no-store | Revokes every session of the caller. |
| ACTION | `revokeSessionAction` (`/admin/settings/security`) | staff (own sessions only) | yes | none | 16 KiB | no-store | 404 for another person's session. |
| ACTION | `inviteUserAction` (`/admin/settings/users`) | owner | yes | none | 16 KiB | no-store | Queues `admin.invite` (token encrypted in the outbox). |
| ACTION | `changeRoleAction` (`/admin/settings/users`) | owner | yes | none | 16 KiB | no-store | Last active owner can't be demoted. Revokes the target's sessions. |
| ACTION | `disableUserAction` (`/admin/settings/users`) | owner | yes | none | 16 KiB | no-store | Last active owner can't be disabled. Revokes the target's sessions. |

**Pages:** every page under `app/admin/(panel)` calls `requireAdminPage`/`loadAsAdmin` (checked by `server/__tests__/admin-guard-scan.unit.test.ts`). The sign-in pages in `app/admin/(auth)` are public by design. The panel layout's redirect to `/admin/login` is for convenience only; services authorize every call.

## Customer accounts (prompt 03B)

Storefront actions go through `performCustomerAction` (`server/http/next-customer.ts`): the same contract as the staff actions (`runAction`: same-origin check, 16 KiB body limit, strict Zod schema, generic errors), but the actor comes **only** from the `__Host-sl_customer` cookie (HttpOnly, Secure, SameSite=Lax, Path=/; 30 d absolute, 14 d idle on the server). The staff cookie is never read here, and the staff runner never reads this one. `auth: "customer"` needs a customer actor before any work; every service method checks again and scopes lookups to the session's `customer_id`. The pending-verification state travels in `__Host-sl_pending` (same attributes, 30 min, AES-GCM sealed). `returnTo` is taken from a hidden field and checked against the allowlist in `shared/return-to.ts` before any redirect.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| GET | `/api/account/me` | public (customer cookie) | n/a (read) | edge `api` | none | `private, no-store` | `{ signedIn:false }` or `{ signedIn:true, firstName }` for the header menu, so storefront pages stay static. Built with `handleRoute`. |
| ACTION | `registerAction` (`/register`) | public | yes | edge `auth` + **Turnstile**; 5 / h per IP; codes: 5 / h per email, 20 / h per IP | 16 KiB | no-store | Same answer for new and existing emails (the existing address gets an "already have an account" email). Sets the pending cookie. |
| ACTION | `verifyEmailAction` (`/verify-email`) | pending ticket + code | yes | 5 wrong codes per code; 50 checks / h per IP | 16 KiB | no-store | Creates the session (new id), clears the pending cookie, redirects to `returnTo`. |
| ACTION | `resendVerifyCodeAction` / `resendResetCodeAction` | pending ticket | yes | 60 s cooldown from the ticket; 5 / h per email; 20 / h per IP | 16 KiB | no-store | Returns when the next resend unlocks (countdown). Same behaviour with or without an account. |
| ACTION | `loginAction` (`/login`) | public (password) | yes | 5 / 15 min per email+IP; 30 / h per IP | 16 KiB | no-store | Same message for every failure. Unverified accounts get a fresh code and go to `/verify-email`. |
| ACTION | `requestPasswordResetAction` (`/forgot-password`) | public | yes | 10 / h per IP; codes as above | 16 KiB | no-store | Always moves on to `/reset-password`; no email for unknown addresses. |
| ACTION | `resetPasswordAction` (`/reset-password`) | pending ticket + code | yes | as `verifyEmailAction` | 16 KiB | no-store | Revokes every session, verifies the email, signs in. |
| ACTION | `customerLogoutAction` (header menu, account nav) | public (cookie) | yes | none | 16 KiB | no-store | Idempotent; clears the cookie. |
| ACTION | `updateNameAction` (`/account/profile`) | customer | yes | none | 16 KiB | no-store | Audited. |
| ACTION | `requestEmailChangeAction` (`/account/profile`) | customer + current password | yes | 5 / h per customer; codes as above | 16 KiB | no-store | Code goes to the new address. |
| ACTION | `confirmEmailChangeAction` (`/account/profile`) | customer + code | yes | 5 wrong codes | 16 KiB | no-store | Rotates the session; queues `customer.email_changed` for the old address. |
| ACTION | `changePasswordAction` (`/account/security`) | customer + current password | yes | 5 / h per customer | 16 KiB | no-store | Rotates the session and revokes the others; queues `customer.password_changed`. |
| ACTION | `addAddressAction` / `updateAddressAction` / `removeAddressAction` / `setDefaultAddressAction` (`/account/addresses`) | customer (own addresses only) | yes | none | 16 KiB | no-store | Max 5; one default (DB constraint). Another customer's address id is a 404. |
| ACTION | `revokeCustomerSessionAction` (`/account/security`) | customer (own sessions only) | yes | none | 16 KiB | no-store | 404 for another customer's session. |
| ACTION | `customerLogoutAllAction` (`/account/security`) | customer | yes | none | 16 KiB | no-store | Revokes every session, clears the cookie. |
| ACTION | `setMarketingConsentAction` (`/account/privacy`) | customer | yes | none | 16 KiB | no-store | Grants or withdraws, with wording version and time (consents table). |
| ACTION | `exportDataAction` (`/account/privacy`) | customer | yes | none | 16 KiB | no-store | This customer's data only, as JSON; audited. |
| ACTION | `deleteAccountAction` (`/account/privacy`) | customer + password + "DELETE" | yes | 5 / h per customer (shared with the other password checks) | 16 KiB | no-store | Refused (409) while an order is open or recently shipped. Anonymises, keeps order totals, revokes sessions, queues `customer.deleted`. |

**Pages:** `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` (public, `noindex`) and `/account/**` (customer; the layout and every page call `requireCustomerPage`/`loadAsCustomer`, checked by `server/__tests__/admin-guard-scan.unit.test.ts`). `/checkout` calls `requireCustomerPage("/checkout", { verified: true })`. All of these send `Cache-Control: private, no-store` (`next.config.mjs`). `/account/orders/[number]` returns 404 for an order that isn't the customer's.

**Authorization matrix:** the `customer` role is in `server/modules/customers/__tests__/sessions.int.test.ts` (a customer session reaches no staff service; staff and customer tokens aren't accepted across realms) and `server/http/__tests__/customer-actions.route.test.ts` (runner level).

## Pricing (prompt 05)

`getQuote` prices the cart on the server for the checkout summary. It is a storefront action (`performCustomerAction`), so it has the same contract as the actions above. The definition lives in `server/http/quote-action.ts` so the route test runs it through `runAction`.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| ACTION | `getQuote` (`/checkout`) | public | yes | edge `api` | 16 KiB | no-store | Strict `QuoteInput` (`productId`, `sizeId`, `colourId`, `qty` 1–10 per item; up to 50 items and 10 extra codes). It never accepts prices. Returns the engine's breakdown plus the prices it used. An unavailable product, size, colour or extra gives `VALIDATION` with `items.<i>.<field>` / `addOnCodes.<i>` paths. |

## Catalogue and store options (prompt 04)

Admin catalogue actions use `performAction` with `auth: "staff"` (same contract as the staff actions above). Inputs are plain objects validated by the strict schemas in `shared/schemas/catalog.ts`. The services allow **owners only** to write; designers get 403. Every write purges the storefront cache after commit (`revalidateTag` for `catalog`, `product:<slug>`, `category:<slug>`, `store-options`; `revalidatePath` for `/`, `/sitemap.xml` and the affected product and collection paths), so a successful save shows "Live on site".

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| ACTION | `saveProductAction` (`/admin/products`) | owner | yes | none | 48 KiB | no-store | Composite save in one transaction: details, categories, sizes, colours, images, status. Publishing needs an image, a size, a colour, an 80-character description and (personalised) a photo slot. A slug change on an active product creates a 308 redirect. |
| ACTION | `setProductStatusAction` | owner | yes | none | 16 KiB | no-store | active / draft / archived, with the same publishing checks. |
| ACTION | `archiveProductAction` | owner | yes | none | 16 KiB | no-store | The admin "delete": the product leaves the store; its URL redirects to its first visible collection. |
| ACTION | `duplicateProductAction` | owner | yes | none | 16 KiB | no-store | Draft copy (`-copy`, `-copy-2`…) with links. |
| ACTION | `createCategoryAction` / `updateCategoryAction` (`/admin/categories`) | owner | yes | none | 16 KiB | no-store | A slug change on a visible category creates a 308 redirect. The cover must be a verified catalogue image. |
| ACTION | `reorderCategoriesAction` | owner | yes | none | 16 KiB | no-store | Must list every category once. |
| ACTION | `setCategoryVisibilityAction` / `setCategoryFeaturedAction` | owner | yes | none | 16 KiB | no-store | Hiding unfeatures; a hidden category can't be featured. |
| ACTION | `deleteCategoryAction` | owner | yes | none | 16 KiB | no-store | 409 with the product count when products use it. |
| ACTION | `saveSizeAction` / `saveColourAction` / `saveAddOnAction` (`/admin/options`) | owner | yes | none | 16 KiB | no-store | Deactivating a size or colour returns the active products that lose it (a warning). |
| ACTION | `deleteOptionAction` | owner | yes | none | 16 KiB | no-store | Hard delete only when no product or past order refers to the option (409 otherwise). |

**Storefront pages** (`/`, `/collections/[slug]`, `/products/[slug]`, `/sitemap.xml`, and the store options on `/checkout`) read through `server/http/catalog-pages.ts`: anonymous, `unstable_cache` with the tags above, `revalidate` 3600 s. Renamed slugs answer **308**; drafts and unknown slugs answer 404; archived products 308 to a collection. Product and collection pages are prerendered from the database at build time (`generateStaticParams`).

## Uploads and media (prompt 06)

The browser asks for a signed PUT URL, uploads the file **straight to R2** (the bytes never pass through the Worker; CORS in `docs/r2-cors.md`), then asks the server to verify it. Routes use `handleRoute` + `uploadRoute(realm, operation)` (`server/http/upload-routes.ts`): POST only, same-origin check, 4 KiB JSON body, strict schemas from `shared/schemas/uploads.ts`, `{ data }` or `{ error: { code, message, requestId } }`, `Cache-Control: private, no-store`. The **store** realm reads only the customer cookie and the anonymous cart cookie (`__Host-sl_cart`: random id + HMAC, HttpOnly, Secure, SameSite=Lax, 30 days; set when a photo upload creates the cart). The **staff** realm reads only the staff cookie, so the identities never mix.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| POST | `/api/uploads/sign` | public (photo → visitor's cart, created if missing) · customer (photo or slip → own order; another customer's order is 404) | yes | 60 / h per IP; 30 / h per cart | 4 KiB | `private, no-store` | Pending row (deleted after 24 h if never completed), key `{env}/{purpose}/{yyyy}/{mm}/{uuid}`, 5-minute signed PUT. 400 type or size, 409 quota (settings `upload_limits`, defaults in `domain/upload-policy.ts`). |
| POST | `/api/uploads/complete` | the uploader only (same cart, or the order's customer); others 403 | yes | covered by sign | 4 KiB | `private, no-store` | Size check, magic bytes (first 4 KiB), dimensions 200–12,000 px, re-encode (EXIF/GPS stripped), 400 px WebP thumbnail, sha256. A failure rejects the row, deletes the object and returns 400 with a message for the customer. Idempotent. `quality.lowResolution` when `printSize` is sent (150 dpi). |
| POST | `/api/uploads/cart` | the signed cart cookie (no cookie: nothing changes) | yes | edge `api` | 20 KiB | `private, no-store` | `{ keep, discard }` upload ids: kept photos stay 7 days from now, discarded ones are due in an hour. Only verified photos of that cart change; others are ignored (ADR 0027). |
| POST, GET | `/api/newsletter/unsubscribe/[token]` | the signed token (HMAC) | no (mail apps call it) | edge `api` | body never read | `private, no-store` | One-click unsubscribe (RFC 8058). POST stops all marketing email to that person, 404 for a wrong token. GET changes nothing: 303 to the page with the button (ADR 0030). |
| POST | `/api/admin/uploads/sign` | staff: proofs designer or owner; catalogue images owner | yes | 60 / h per IP | 4 KiB | `private, no-store` | Same as the store route, staff cookie only. Never accepts the cart owner. |
| POST | `/api/admin/uploads/complete` | the staff member who started the upload | yes | covered by sign | 4 KiB | `private, no-store` | Catalogue images are re-encoded to WebP (≤ 2000 px) and moved to the public bucket (ADR 0012). |
| ACTION | `getMediaDownloadUrlAction` (`/admin/orders`: lightbox originals) | staff (designer, owner) | yes | none | 16 KiB | no-store | 10-minute signed link named `SL2052_item1_photo1.jpg` (or `SL2052_slip.pdf`), audited `media.downloaded`. Catalogue images return their public URL. |

Server-only methods (no route): `attachToOrder` (checkout, prompt 07, inside the order transaction), `markForDeletion` and `purgeDue` (retention job, prompt 12; system actor only).

## Checkout (prompt 07, customer accounts)

Checkout needs a **verified customer session** (no guest checkout). The actions are storefront actions (`performCustomerAction`, `runAction` contract: same-origin, body limit, strict schema, actor from `__Host-sl_customer`, `{ ok:false }` errors). Definitions live in `server/http/checkout-actions.ts`; the status route in `server/http/order-status-route.ts`.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| ACTION | `validateCart` (`/checkout`, step 1) | customer | yes | edge `api` | 64 KiB | no-store | Per line: `unavailable` (product, size, colour), `missing_photos`, `price_changed { oldUnit, newUnit }` (a warning only; the browser's price is never charged). |
| ACTION | `createOrder` (`/checkout`, step 3) | verified customer | yes | edge `write`; 10 / h per IP, 10 / h per customer, 5 / h per phone (no Turnstile: guide §10.3) | 64 KiB | no-store | Strict `CreateOrderInput` (`shared/schemas/checkout.ts`): no price or total anywhere. One transaction: quote, snapshots, photos moved from the `__Host-sl_cart` cart, wall art taken off the stock (more than is left: 400 on `items.N.qty`), order + items + photos + add-ons, `order.created` event and audit row, `order.received` outbox message, then the payment method's next step. The same `idempotencyKey` returns the same order (another customer's key: 409). Clears the cart cookie on success. Returns `{ orderNumber, method, next }`. |
| GET | `/api/account/orders/[number]/status` | customer (owner only; another customer's order or an unknown number: 404; no session: 401) | n/a (read) | edge `api` | none | `private, no-store` | `{ data: { paymentStatus, stage } }` for the return page's polling. POST, PUT, PATCH and DELETE answer 405 (`Allow: GET`). |

**Pages:** `/checkout` (verified customer; pre-fills the account name, email, default address and the last order's phone; "Load sample cart" only outside production) and `/checkout/success?order=<number>` (owner only, 404 otherwise; `noindex`, `no-referrer`; bank details and the slip link for bank transfers).

## Order workflow (prompt 09)

Staff actions on `/admin/orders`, defined in `app/admin/(panel)/orders/actions.ts`. Each one uses `performAction` (`runAction` contract: same-origin, 16 KiB body limit, strict schema from `shared/schemas/orders.ts`, staff session checked before any work, `{ ok:false }` errors with a `requestId`). The orders services check the role again and the state machine (`server/modules/orders/domain/order-state-machine.ts`) checks the transition. A stage change is a conditional `UPDATE … WHERE stage = :from`; losing a race answers 409 and the board asks for a refresh.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| ACTION | `listOrdersAction` | staff (designer, owner) | yes | none | 16 KiB | no-store | One stage, sorted by needed-by date (no date last), then oldest first; keyset cursor; `q` searches number, name, phone (any format) and city. Counts per stage for the tabs. Designers see masked names outside the studio stages. |
| ACTION | `getOrderAction` | staff (designer, owner) | yes | none | 16 KiB | no-store | Full order: items, 10-minute thumbnail links, add-ons, payment, checklist, shipment, timeline, couriers, the bank-transfer slips the customer sent (hidden while details are masked), `allowedNextStages`. Designers get masked contact details for unpaid and cancelled orders, and for orders shipped more than 30 days ago. 404 unknown. |
| ACTION | `startDesignAction` | staff | yes | none | 16 KiB | no-store | `new → designing`. Audit + order event. |
| ACTION | `recordChangesAction` | staff | yes | none | 16 KiB | no-store | `proof_sent → designing` with the customer's request (10–1000 chars). |
| ACTION | `recordApprovalAction` | staff | yes | none | 16 KiB | no-store | `proof_sent → production` with how the customer approved (5–1000 chars). |
| ACTION | `toggleProductionCheckAction` | staff | yes | none | 16 KiB | no-store | Ticks or unticks printed / framed / quality checked / packed. Production stage only (409 otherwise). |
| ACTION | `markOrderReadyAction` | staff | yes | none | 16 KiB | no-store | `→ ready_to_ship` (ADR 0033): from `production` with all four checks done, or from `new`/`designing` when every item is wall art (409 otherwise). Queues `order.ready_to_ship` for the customer. |
| ACTION | `shipOrderAction` | staff | yes | none | 16 KiB | no-store | `ready_to_ship → shipped`, or `production → shipped` with all four checks done; a courier from settings, tracking `^[A-Z0-9-]{6,30}$` (upper-cased). One shipment per order (409). Queues `order.shipped` when `notifyCustomer`. Photos marked for deletion 90 days later (`retention_days_photos`). |
| ACTION | `cancelOrderAction` | **owner** (designer 403) | yes | none | 16 KiB | no-store | Any stage before `shipped`, with a reason (3–300 chars). Queues `order.cancelled`; wall art goes back in stock; photos deleted after 7 days. `refundSuggested` for paid orders (the refund itself is `refundAction`). |
| ACTION | `addOrderNoteAction` | staff | yes | none | 16 KiB | no-store | Internal note (1–2000 chars) as an order event of type `note`; audited `order.note_added`. Never shown to customers. |
| ACTION | `orderPhotosAction` | staff | yes | none | 16 KiB | no-store | 10-minute links to every customer photo, in item and slot order, named `SL2052_item1_photo1.jpg`. The browser downloads them one by one (no server zip). Each link audited `media.downloaded`, the batch `orders.photos_downloaded`. |
| ACTION | `exportOrdersAction` | **owner** (designer 403) | yes | none | 16 KiB | no-store | CSV of orders placed between two Colombo dates (inclusive). Order-level columns only, no photo links; cells starting `= + - @` (and tab / CR) get a `'` prefix. Audited `orders.exported` with the range and row count. |

**Pages:** `/admin/orders?stage=<stage>` (staff; loads the first page on the server) and `/admin` (overview: real stage counts and occasion deadlines through `orders.query.overview`).

## Proofs and the order portal (prompt 10)

Staff actions live in `app/admin/(panel)/orders/actions.ts` (`performAction`). Customer actions live in `app/(store)/proof/actions.ts` (`performCustomerAction`, `auth: "customer"`). They use the same `runAction` contract: same-origin, body limit, a strict schema from `shared/schemas/proofs.ts` and `{ ok:false }` errors. The proofs services check the actor, the order's owner, the stage and the proof version again.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| ACTION | `sendProofAction` | staff (designer, owner) | yes | none | 16 KiB | no-store | The order must be in `designing` (409 otherwise). The `uploadId` must be a verified proof upload owned by the order. The message is 10–1000 chars, and the channel is `whatsapp` or `email`. Images get a watermarked WebP preview (max 1600 px); PDFs get no preview. Creates version n+1 with a new token valid 30 days, moves the order `designing → proof_sent` and queues `proof.sent` (with the token encrypted). Returns `{ proofId, version, expiresAt, whatsappUrl }`. |
| ACTION | `listProofsAction` | staff | yes | none | 16 KiB | no-store | Every version for an order, newest first: message, decision, who decided, the note, `replaced`, and a 10-minute preview link. |
| ACTION | `decideProofAction(token, input)` | customer (the order's owner) | yes | edge `api` | 16 KiB | no-store | `{ decision: "approved" }`, or `{ decision: "changes_requested", note }` with a note of 10–1000 chars. Only the latest pending version of an order in `proof_sent`. Replaced or already decided → 409, expired → 410, someone else's or an unknown link → 404. Records the time and IP. Approved → `production`, changes → `designing`. Queues `proof.approved` / `proof.changes_requested`, plus `alert.proof_extra_revision` once the free revisions are used up. |
| ACTION | `decideOrderProofAction(number, input)` | customer (the order's owner) | yes | edge `api` | 16 KiB | no-store | The same decision on the order's latest proof, from the account area. No proof yet → 409. |

`recordChangesAction` and `recordApprovalAction` (prompt 09) now also mark the latest pending proof as decided by staff, in the same transaction, with the staff note as evidence.

**Pages** (all send `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` and `Cache-Control: private, no-store` from `lib/private-headers.mjs`):
- `/proof/[token]`: needs the owning customer's session. Signed out, it redirects to `/login?returnTo=/proof/<token>` (`/proof` is on the returnTo allowlist). Another customer's link, an unknown link or a malformed link → 404. The customer's own expired, undecided link gets a friendly "expired" page.
- `/account/orders/[number]`: the order portal. It shows the customer-safe timeline, the current proof link, the bank-slip upload (only while a bank transfer is pending), tracking with the courier link from `courier_tracking_urls`, items, personalisation, 10-minute photo thumbnails, the payment breakdown, refunds, a receipt link, the masked delivery address and WhatsApp support pre-filled with the order number.
- `/account/orders/[number]/proof`: the order's latest proof, reached by order number. Raw tokens are never stored, so the account area can't rebuild the emailed link.
- `/account/orders/[number]/receipt`: a printable receipt (print or save as PDF from the browser).

## Notifications (prompt 11)

Owner actions live in `app/admin/(panel)/messages/actions.ts` and `app/admin/(panel)/settings/actions.ts` (`performAction`, `auth: "staff"`). The services allow the **owner** only (designers 403, signed out 401).

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| ACTION | `listMessagesAction` (`/admin/messages`) | owner | yes | none | 16 KiB | no-store | Strict `MessageListInput`: optional `status`, optional `before` cursor `{ createdAt, id }` (keyset; ties broken by id). 50 a page, newest first, with counts per status. Each row: type, status, attempts, order number, last error (class and short reason), queued / next try / sent times. Never the payload or a recipient. |
| ACTION | `retryMessageAction` (`/admin/messages`) | owner | yes | none | 16 KiB | no-store | `{ id }`. Only a `dead` message: back to `pending` with 0 attempts, audited `messages.retried`; anything else (or unknown) → 409. `notifies: true`, so the outbox is flushed after the response. |
| ACTION | `testCampaignAction`, `sendCampaignAction`, `stopCampaignAction` (`/admin/emails`) | owner | yes | edge `write`/`api`; tests 10 an hour | 16 KiB | no-store | Strict `CampaignContent` / `SendCampaignInput` / `StopCampaignInput`. Test: one copy to the signed-in owner. Send: one outbox row per recipient, once per `id`; audited with the count only. Stop: emails not sent yet are dropped. |
| ACTION | `subscribeAction` (every storefront page) | public | yes | edge `auth` + **Turnstile**; 10/h per IP, 3/day per address, 30/day in all | 16 KiB | no-store | Strict `SubscribeInput`. Queues a confirmation email; the same answer for every address. |
| ACTION | `subscribeCheckAction` (every storefront page) | public | yes | edge `api` | 16 KiB | no-store | No input. The public Turnstile site key, or null when it's off. Called when someone starts using the Subscribe form. |
| ACTION | `confirmSubscriptionAction`, `unsubscribeAction` (`/newsletter/confirm/[token]`, `/newsletter/unsubscribe/[token]`) | the signed token | yes | edge `write` | 16 KiB | no-store | `{ done }`: false when the link isn't valid any more. |
| ~~ACTION~~ | ~~`updateNotificationSettingsAction`~~ | n/a | n/a | n/a | n/a | n/a | **Removed in prompt 13**: these keys are now edited in `/admin/settings` (Store and Studio sections) through `updateSettingsSectionAction`. Was: strict `NotificationSettingsInput`: support email (trimmed, lower-cased), WhatsApp number (Sri Lankan mobile → E.164), Google review link (https or empty = off), quiet hours on/off, free revisions 0–20. All saved in one transaction; audited `settings.notifications_updated` with the keys, not the values. |

**Outbox flush.** Actions marked `notifies: true` (checkout `createOrder`, slip submission, proof decisions, account email/password changes and resets, staff invite and password reset, admin login, cancel, ship, refund, bank verification, proof send, message retry) and the PayHere notify route call `flushOutboxSoon()` after a successful response: `after()` runs the outbox processor for up to 5 messages with a system actor and never throws. It's best-effort; the job runner (prompt 12) is the durable path.

**Pages:** `/admin/emails` and `/admin/messages` call `requireAdminPage(["owner"])`. `/admin/settings/notifications` still calls `requireAdminPage(["owner"])`, then answers a permanent redirect to `/admin/settings#store` (prompt 13).

## Payments (prompt 08)

Card payments use PayHere's **hosted checkout**: the browser POSTs a form we build on the server (hash computed server-side, no secret in the fields) to `https://sandbox.payhere.lk/pay/checkout` or `https://www.payhere.lk/pay/checkout`. Only the verified notify (and reconciliation through the same function) marks a card order paid; the return URL never changes state. Customer actions use `performCustomerAction`; staff actions use `performAction` (`runAction` contract). Every service method authorizes again.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| POST | `/api/payhere/notify` | none: merchant id + `md5sig` (constant time) authenticate it | **no** (server-to-server; signature instead) | rejected notifies stored at most 30 / min per IP (beyond: logged only) | 16 KiB (413 beyond) | `no-store` | `application/x-www-form-urlencoded` only; anything else is malformed → 200, nothing stored. Bad signature or merchant → stored redacted with `sig_valid=false`, no change, 200. Verified → event dedupe on (payment id, status code), conditional updates per `payments/state.ts`, audit (actor `payhere`), outbox, 200. Database failure → 500 so PayHere retries. The body is always the fixed text `OK`; nothing is echoed. GET, PUT, PATCH and DELETE answer 405 (`Allow: POST`). |
| ACTION | `retryPayment` (`/checkout/complete`, `/checkout?resume=`) | customer (the order's owner; others 404) | yes | 5 / h per order | 16 KiB | no-store | Only when payment is `failed`, `cancelled` or `expired` and the order isn't cancelled (409 otherwise). New attempt `SL2052-<n+1>` for the stored total (never re-priced); an order past its time gets 24 more hours, or 409 when its wall art has sold out since. Returns the PayHere form. |
| ACTION | `submitBankSlipAction` (`/account/orders/[number]`) | customer (owner of a bank-transfer order; others 404) | yes | 10 / h per order | 16 KiB | no-store | The upload must be a **verified** slip uploaded for that order (400 otherwise). Records `payment.slip_submitted` and alerts staff. 409 once paid or cancelled. |
| ACTION | `verifyBankPaymentAction` | owner | yes | none | 16 KiB | no-store | Needs a submitted slip. `paid`, stage `new` (if still awaiting payment), one `bank_verifications` row (409 on a second verification). Accepts a late transfer for an expired order (flagged for review if its wall art has sold out since). |
| ACTION | `refundAction` | owner | yes | none | 16 KiB | no-store | Card orders only (bank-transfer refunds: `TODO(client)`). Requested + succeeded refunds never exceed the payment (409). Refund row `requested` → PayHere Refund API → `succeeded` (`partially_refunded`/`refunded`) or `failed` (payment status unchanged; 402 `PAYMENT` error). |
| ACTION | `retryRetrievalAction` | staff (designer, owner) | yes | none | 16 KiB | no-store | Retrieval API re-check of the latest attempt: `match`, `applied` (a missed payment, applied as source `reconcile`), `mismatch` (flagged `needs_review` + owner alert) or `not_found`. A PayHere outage changes nothing. |

**Pages:** `/checkout/complete?order=<number>` is PayHere's `return_url` (customer session survives the redirect because the cookie is `SameSite=Lax`; owner only, card orders only, 404 otherwise; `noindex`, `no-referrer`). It polls the status route every 3 s for up to 60 s and offers a retry after a failure. `/checkout?resume=<number>` is the `cancel_url` (same checks; same view with "not completed" copy). `/account/orders/[number]` shows the bank slip upload while a bank-transfer order is unpaid.

Server-only methods (no route): `startCardPayment`/`resumeCardPayment` (checkout's `CardPaymentStarter`, inside the order transaction), `processVerifiedNotify` (notify and reconciliation), `confirmWithRetrieval(rc, attemptId)` (jobs module, system actor; queued as `payment.retrieval_check` after every notified success).

## Scheduled jobs (prompt 12)

Jobs run from Cloudflare cron triggers (`worker/index.ts` → `scheduled()` → `JobRunner.runForCron(event.cron)`), not from a route. The HTTP route below is the VPS fallback only.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| POST | `/api/cron/[job]` | `Authorization: Bearer <CRON_SECRET>`, compared in constant time | **no** (server-to-server; bearer instead) | **none** (edge `exempt`: cron callers are never throttled, guide §10.1) | no body read | `no-store` | **404 unless `CRON_HTTP_ENABLED=true`.** Missing or wrong bearer (or no secret configured) → 401. Unknown job → 404. Runs the job as the system actor exactly like a cron trigger; answers `{ job, status, stats, error }` (500 when the job failed, 200 for succeeded or skipped). GET, PUT, PATCH and DELETE answer 405 (`Allow: POST`). |
| ACTION | `runJobAction` (`/admin/settings/jobs`) | owner | yes | none | 16 KiB | no-store | Strict `RunJobInput` `{ job }` (one of the 8 names). Audited `job.run_requested` before the run, then the job runs as the system (the lock applies: a run already going → `skipped`). `notifies: true`. |

**Pages:** `/admin/settings/jobs` (`requireAdminPage(["owner"])`) lists each job with its schedule in Colombo time and UTC cron, its last run (status, start, counters, error) and "Run now". The owner's header menu links to it.

## Dashboard, audit log, store settings and customers (prompt 13)

Actions live in `app/admin/(panel)/settings/actions.ts` and `app/admin/(panel)/customers/actions.ts` (`performAction`, `auth: "staff"`: an MFA-verified staff session). Each service method then checks the role: **owner only** unless stated, designers 403, signed out 401. Every change and every export is audited.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| PAGE | `/admin` | owner, designer | n/a (read) | none | none | data cached 60 s per role + range, tag `dashboard` | `?range=7d|30d|month|custom&from&to` (strict `DashboardInput`; custom ≤ 366 days; an invalid query falls back to 7 days). Designers get `null` for every financial figure (revenue, paid orders, AOV, sales chart, payment mix, conversion, customer KPIs, product revenue). |
| PAGE | `/admin/settings` | owner (all sections, editable) · designer (read-only studio summary) | n/a | none | none | dynamic | Sections Store / Checkout / Studio / Notifications / Security. |
| ACTION | `updateSettingsSectionAction` (`/admin/settings`) | owner | yes | none | 16 KiB | no-store | Strict `UpdateSettingsSectionInput` `{ section, values }`; each key validated by its own Zod schema (`shared/schemas/settings.ts`), keys from another section → 400. Only changed keys are written, in one transaction, each audited `settings.updated` (entity = key) with before/after; customer comments are audited as a count only; the bank account number is masked (`•••• 6789`) in the audit and in every read view. Purges the `settings`, `store-options` and `checkout-options` cache tags. |
| PAGE | `/admin/settings/audit` | owner | n/a | none | none | dynamic | Filters (GET form): actor type, actor id, action prefix, entity type, entity id, from/to (Colombo dates). Keyset paging (`?cursor=`), 50 a page (`limit` up to 100), newest first; a JSON diff of before/after per row. |
| ACTION | `exportAuditAction` (`/admin/settings/audit`) | owner | yes | none | 16 KiB | no-store | Strict `AuditExportInput`: `from`/`to` required, at most 92 days, at most 10 000 rows (`truncated` flag). CSV cells starting with `= + - @` tab or CR are prefixed with `'` (`server/lib/csv.ts`). The export is itself audited `audit.exported` with the range, filters and row count. |
| PAGE | `/admin/customers` | owner | n/a | none | none | dynamic | Search name/email (`ILIKE`, wildcards escaped), status filter, keyset paging, 25 a page (`limit` up to 100). |
| PAGE | `/admin/customers/[id]` | owner | n/a | none | none | dynamic | Profile, verification, status, order summaries (number, stage, total, date). Unknown id → 404. |
| ACTION | `setCustomerDisabledAction` | owner | yes | none | 16 KiB | no-store | Strict `{ customerId, disabled }`. Disabling revokes every customer session. Audited `customer.disabled` / `customer.enabled`. A deleted or unknown account → 404. |
| ACTION | `exportCustomerDataAction` | owner | yes | none | 16 KiB | no-store | `{ customerId }`. The same JSON the customer's own export gives (PDPA access request). Audited `customer.data_exported_by_staff`. |
| ACTION | `deleteCustomerAction` | owner | yes | none | 16 KiB | no-store | Strict `{ customerId, confirm: "DELETE" }`. Same rules as the customer's own deletion (409 while an order is open or recently shipped): anonymises, keeps order totals, revokes sessions, queues `customer.deleted`. Audited `customer.deleted_by_staff`. `notifies: true`. |

**Dashboard cache invalidation.** `ActionDefinition.invalidates` lists cache tags purged after a successful action. The order and payment actions (`createOrder`, payment retry, slip submission, bank verification, refund, retrieval retry, start design, record changes/approval, send proof, proof decisions, ship, cancel) and the PayHere notify route purge the `dashboard` tag. Cron jobs don't; the 60 s TTL covers them.

## SEO and public data (prompt 14)

Public, anonymous, read-only. No same-origin check (GET only), no rate limit beyond Cloudflare's, no personal data in any response.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| GET | `/sitemap.xml` | public | n/a (read) | none | none | ISR 1 h, data tag `catalog` | Home, the built-in collections, visible categories, active products (with image URLs) and approved information pages. `lastModified` from `updated_at` (none for static pages). Never admin, account, checkout, order, proof or API URLs. |
| GET | `/robots.txt` | public | n/a | none | none | dynamic (per request) | Production: allow `/`, disallow `/admin`, `/checkout`, `/api/`, `/order/`, `/proof/`, `/account`, `/cart`, plus the sitemap URL. Any other `APP_ENV` (or an unreadable one): `Disallow: /`, no sitemap. |
| GET | `/feeds/products.xml` | public | n/a | none | none | `public, max-age=3600, s-maxage=3600, stale-while-revalidate=600`; data tags `catalog`, `settings` | RSS 2.0 with `xmlns:g`: one item per product × active size, `item_group_id` = product id, price `"3490.00 LKR"` from the pricing engine, `sale_price` (+ effective date) while a discount runs. Active products only. |
| GET | `/opengraph-image` | public | n/a | none | none | static | 1200×630 PNG brand card (`next/og`). |
| GET | `/products/[slug]/opengraph-image` | public | n/a | none | none | ISR 1 h | Product photo (re-encoded to JPEG; omitted if unavailable), name and "From Rs X". Unknown slug → brand card. |
| GET | `/collections/[slug]/opengraph-image` | public | n/a | none | none | ISR 1 h | Collection name, description and number of pieces. |
| PROXY | every path except `_next/static`, `_next/image`, `favicon.ico` (`proxy.ts`) | n/a | n/a | none | none | n/a | Production only: a request not on the canonical origin (apex, `*.workers.dev`, plain http) → **one** 308 to `https://www.secretlife.lk` + path + query (`/api/*` excluded so webhooks keep their URL). `X-Robots-Tag: noindex, nofollow` on every response outside production, and in production on `/admin`, `/checkout`, `/cart`, `/account`, `/proof`, `/order`, `/api` and the sign-in pages. Not an authorization layer. |

Slug redirects (renamed or archived products and categories) stay in the pages: `settle()` answers a permanent **308** in one hop.

## Generated inventory

<!-- route-inventory:start (generated by `npm run routes:write`; do not edit) -->

### Route handlers (14)

| Path | Methods | Guard | Edge | Schema |
|---|---|---|---|---|
| `/api/account/me` | GET | public: says only whether a customer is signed in (and the first name), from the customer cookie | `api` | n/a (no body) |
| `/api/account/orders/[number]/status` | GET | customer session; the order must be the caller's (OrderStatusService.getStatus) | `api` | n/a (no body) |
| `/api/admin/uploads/complete` | POST | staff session (staff cookie only); UploadCompletionService authorizes by purpose | `operation === "sign" ? "write" : "api"` | CompleteUploadInput |
| `/api/admin/uploads/sign` | POST | staff session (staff cookie only); UploadRequestService authorizes by purpose | `operation === "sign" ? "write" : "api"` | RequestUploadInput |
| `/api/cron/[job]` | POST | Authorization: Bearer CRON_SECRET (constant-time); 404 unless CRON_HTTP_ENABLED | `exempt` | none (no body is read; the job name is checked against JOB_NAMES) |
| `/api/csp-report` | POST | public: browsers send CSP violation reports anonymously | `report` | ReportingApi / LegacyReport (lenient on purpose: browsers add fields; only three are kept, cleaned) |
| `/api/health/deep` | GET | Authorization: Bearer CRON_SECRET (constant-time), for the external uptime monitor | `api` | n/a (no body) |
| `/api/health` | GET | public: uptime check; answers only ok/degraded | `api` | n/a (no body) |
| `/api/newsletter/unsubscribe/[token]` | POST, GET | the signed token in the path (HMAC); NewsletterService only stops that recipient's emails | `api` | none (the body is never read; the token is checked against its signature) |
| `/api/payhere/notify` | POST | PayHere md5sig, verified before any work (payments module) | `exempt` | NotifySchema |
| `/api/uploads/cart` | POST | the signed cart cookie; CartPhotoService only changes that cart's own photos | `operation === "sign" ? "write" : "api"` | CartPhotosInput |
| `/api/uploads/complete` | POST | customer session or the signed cart cookie; UploadCompletionService checks ownership | `operation === "sign" ? "write" : "api"` | CompleteUploadInput |
| `/api/uploads/sign` | POST | customer session or the signed cart cookie; UploadRequestService checks ownership | `operation === "sign" ? "write" : "api"` | RequestUploadInput |
| `/feeds/products.xml` | GET | public: the product feed for Google Merchant Center and Meta | `none (cached)` | n/a (no body) |

### Server actions (92)

| Action | Auth | Edge | Schema | Turnstile | File |
|---|---|---|---|---|---|
| `payments.retry` | customer | `write` | `RetryPaymentInput` |  | `app/(checkout)/checkout/actions.ts` |
| `customer.register` | public | `auth` | `RegisterInput` | yes | `app/(store)/(customer-auth)/actions.ts` |
| `customer.verify_email` | public | `auth` | `OtpCodeInput` |  | `app/(store)/(customer-auth)/actions.ts` |
| `customer.verify_email.resend` | public | `auth` | `EmptyInput` | yes | `app/(store)/(customer-auth)/actions.ts` |
| `customer.password.resend` | public | `auth` | `EmptyInput` | yes | `app/(store)/(customer-auth)/actions.ts` |
| `customer.login` | public | `auth` | `LoginInput` | yes | `app/(store)/(customer-auth)/actions.ts` |
| `customer.password.reset_request` | public | `auth` | `EmailInput` | yes | `app/(store)/(customer-auth)/actions.ts` |
| `customer.password.reset` | public | `auth` | `ResetPasswordInput` |  | `app/(store)/(customer-auth)/actions.ts` |
| `customer.logout` | public | `api` | `EmptyInput` |  | `app/(store)/(customer-auth)/actions.ts` |
| `customer.profile.name` | customer | `api` | `UpdateNameInput` |  | `app/(store)/account/actions.ts` |
| `customer.email.change_request` | customer | `auth` | `EmailChangeInput` |  | `app/(store)/account/actions.ts` |
| `customer.email.change_confirm` | customer | `auth` | `ConfirmEmailChangeInput` |  | `app/(store)/account/actions.ts` |
| `customer.password.change` | customer | `auth` | `ChangePasswordInput` |  | `app/(store)/account/actions.ts` |
| `customer.address.add` | customer | `api` | `AddressInput` |  | `app/(store)/account/actions.ts` |
| `customer.address.update` | customer | `api` | `UpdateAddressInput` |  | `app/(store)/account/actions.ts` |
| `customer.address.remove` | customer | `api` | `AddressIdInput` |  | `app/(store)/account/actions.ts` |
| `customer.address.default` | customer | `api` | `AddressIdInput` |  | `app/(store)/account/actions.ts` |
| `customer.session.revoke` | customer | `api` | `SessionIdInput` |  | `app/(store)/account/actions.ts` |
| `customer.logout_all` | customer | `api` | `EmptyInput` |  | `app/(store)/account/actions.ts` |
| `customer.consent.marketing` | customer | `api` | `MarketingConsentInput` |  | `app/(store)/account/actions.ts` |
| `customer.privacy.export` | customer | `api` | `EmptyInput` |  | `app/(store)/account/actions.ts` |
| `customer.privacy.delete` | customer | `api` | `DeleteAccountInput` |  | `app/(store)/account/actions.ts` |
| `payments.submit_slip` | customer | `write` | `SubmitBankSlipInput` |  | `app/(store)/account/actions.ts` |
| `newsletter.subscribe` | public | `auth` | `SubscribeInput` | yes | `app/(store)/newsletter/actions.ts` |
| `newsletter.check` | public | `api` | `EmptyInput` |  | `app/(store)/newsletter/actions.ts` |
| `newsletter.confirm` | public | `write` | `NewsletterTokenInput` |  | `app/(store)/newsletter/actions.ts` |
| `newsletter.unsubscribe` | public | `write` | `NewsletterTokenInput` |  | `app/(store)/newsletter/actions.ts` |
| `reviews.mine` | public | `api` | `ReviewProductInput` |  | `app/(store)/products/reviews-actions.ts` |
| `reviews.save` | customer | `write` | `SaveReviewInput` |  | `app/(store)/products/reviews-actions.ts` |
| `proofs.decide` | customer | `api` | `ProofTokenDecisionInput` |  | `app/(store)/proof/actions.ts` |
| `proofs.decide_for_order` | customer | `api` | `ProofOrderDecisionInput` |  | `app/(store)/proof/actions.ts` |
| `admin.login` | public | `auth` | `LoginInput` | yes | `app/admin/(auth)/actions.ts` |
| `admin.mfa.totp` | public | `auth` | `TotpCodeInput` |  | `app/admin/(auth)/actions.ts` |
| `admin.mfa.recovery` | public | `auth` | `RecoveryCodeInput` |  | `app/admin/(auth)/actions.ts` |
| `admin.mfa.enrol` | public | `auth` | `TotpCodeInput` |  | `app/admin/(auth)/actions.ts` |
| `admin.invite.accept` | public | `auth` | `AcceptInviteInput` |  | `app/admin/(auth)/actions.ts` |
| `admin.password.reset_request` | public | `auth` | `PasswordResetRequestInput` | yes | `app/admin/(auth)/actions.ts` |
| `admin.password.reset` | public | `auth` | `ResetPasswordInput` |  | `app/admin/(auth)/actions.ts` |
| `admin.logout` | public | `api` | `EmptyInput` |  | `app/admin/(auth)/actions.ts` |
| `catalog.category.create` | staff | `api` | `CreateCategoryInput` |  | `app/admin/(panel)/categories/actions.ts` |
| `catalog.category.update` | staff | `api` | `UpdateCategoryInput` |  | `app/admin/(panel)/categories/actions.ts` |
| `catalog.category.reorder` | staff | `api` | `ReorderInput` |  | `app/admin/(panel)/categories/actions.ts` |
| `catalog.category.set_visibility` | staff | `api` | `SetVisibilityInput` |  | `app/admin/(panel)/categories/actions.ts` |
| `catalog.category.set_featured` | staff | `api` | `SetFeaturedInput` |  | `app/admin/(panel)/categories/actions.ts` |
| `catalog.category.delete` | staff | `api` | `IdInput` |  | `app/admin/(panel)/categories/actions.ts` |
| `customers.set_disabled` | staff | `api` | `SetCustomerDisabledInput` |  | `app/admin/(panel)/customers/actions.ts` |
| `customers.export_data` | staff | `api` | `AdminCustomerIdInput` |  | `app/admin/(panel)/customers/actions.ts` |
| `customers.delete` | staff | `api` | `AdminDeleteCustomerInput` |  | `app/admin/(panel)/customers/actions.ts` |
| `campaign.test` | staff | `write` | `CampaignContent` |  | `app/admin/(panel)/emails/actions.ts` |
| `campaign.send` | staff | `write` | `SendCampaignInput` |  | `app/admin/(panel)/emails/actions.ts` |
| `campaign.stop` | staff | `api` | `StopCampaignInput` |  | `app/admin/(panel)/emails/actions.ts` |
| `messages.list` | staff | `api` | `MessageListInput` |  | `app/admin/(panel)/messages/actions.ts` |
| `messages.retry` | staff | `api` | `RetryMessageInput` |  | `app/admin/(panel)/messages/actions.ts` |
| `settings.size.save` | staff | `api` | `SaveFrameSizeInput` |  | `app/admin/(panel)/options/actions.ts` |
| `settings.colour.save` | staff | `api` | `SaveFrameColourInput` |  | `app/admin/(panel)/options/actions.ts` |
| `settings.frame_type.save` | staff | `api` | `SaveFrameTypeInput` |  | `app/admin/(panel)/options/actions.ts` |
| `settings.add_on.save` | staff | `api` | `SaveAddOnInput` |  | `app/admin/(panel)/options/actions.ts` |
| `settings.option.delete` | staff | `api` | `DeleteOptionInput` |  | `app/admin/(panel)/options/actions.ts` |
| `uploads.download_url` | staff | `api` | `DownloadUrlInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `payments.verify_bank` | staff | `api` | `VerifyBankPaymentInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `payments.refund` | staff | `api` | `RefundInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `payments.retry_retrieval` | staff | `api` | `StaffOrderInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.list` | staff | `api` | `ListOrdersInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.get` | staff | `api` | `OrderIdInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.start_design` | staff | `api` | `OrderIdInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.record_changes` | staff | `api` | `RecordChangesInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.record_approval` | staff | `api` | `RecordApprovalInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.toggle_check` | staff | `api` | `ProductionCheckInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.mark_ready` | staff | `api` | `OrderIdInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.ship` | staff | `api` | `ShipInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.cancel` | staff | `api` | `CancelOrderInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.add_note` | staff | `api` | `InternalNoteInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.photo_zip` | staff | `api` | `OrderIdInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `orders.export_csv` | staff | `api` | `ExportOrdersInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `proofs.send` | staff | `api` | `SendProofInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `proofs.list` | staff | `api` | `ProofListInput` |  | `app/admin/(panel)/orders/actions.ts` |
| `catalog.product.save` | staff | `api` | `SaveProductInput` |  | `app/admin/(panel)/products/actions.ts` |
| `catalog.product.set_status` | staff | `api` | `SetStatusInput` |  | `app/admin/(panel)/products/actions.ts` |
| `catalog.product.archive` | staff | `api` | `IdInput` |  | `app/admin/(panel)/products/actions.ts` |
| `catalog.product.duplicate` | staff | `api` | `IdInput` |  | `app/admin/(panel)/products/actions.ts` |
| `reviews.set_hidden` | staff | `api` | `SetReviewHiddenInput` |  | `app/admin/(panel)/reviews/actions.ts` |
| `admin.session.revoke` | staff | `api` | `SessionIdInput` |  | `app/admin/(panel)/settings/actions.ts` |
| `admin.logout_all` | staff | `api` | `EmptyInput` |  | `app/admin/(panel)/settings/actions.ts` |
| `admin.user.invite` | staff | `api` | `InviteInput` |  | `app/admin/(panel)/settings/actions.ts` |
| `admin.user.change_role` | staff | `api` | `ChangeRoleInput` |  | `app/admin/(panel)/settings/actions.ts` |
| `admin.user.disable` | staff | `api` | `UserIdInput` |  | `app/admin/(panel)/settings/actions.ts` |
| `settings.update_section` | staff | `api` | `UpdateSettingsSectionInput` |  | `app/admin/(panel)/settings/actions.ts` |
| `audit.export` | staff | `api` | `AuditExportInput` |  | `app/admin/(panel)/settings/actions.ts` |
| `jobs.run_now` | staff | `api` | `RunJobInput` |  | `app/admin/(panel)/settings/actions.ts` |
| `checkout.createOrder` | customer | `write` | `CreateOrderInput` |  | `server/http/checkout-actions.ts` |
| `checkout.validateCart` | customer | `api` | `ValidateCartInput` |  | `server/http/checkout-actions.ts` |
| `pricing.getQuote` | public | `api` | `QuoteInput` |  | `server/http/quote-action.ts` |

<!-- route-inventory:end -->
