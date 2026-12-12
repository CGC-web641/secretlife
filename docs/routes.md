# API routes and server actions

Every endpoint follows the API contract in `APP_SECURITY_GUIDELINES.md` (API-1…API-12). Add a row whenever you add a route or server action.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| GET | `/api/health` | public | n/a (read) | 60/min per IP | none | `private, no-store` | `{ status, checks: { database }, time }`; 200 ok, 503 degraded. Built with `handleRoute`. |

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
| GET | `/api/account/me` | public (customer cookie) | n/a (read) | 120/min per IP | none | `private, no-store` | `{ signedIn:false }` or `{ signedIn:true, firstName }` for the header menu, so storefront pages stay static. Built with `handleRoute`. |
| ACTION | `registerAction` (`/register`) | public | yes | 5 / h per IP; codes: 5 / h per email, 20 / h per IP; optional Turnstile (off, `TODO(client)`) | 16 KiB | no-store | Same answer for new and existing emails (the existing address gets an "already have an account" email). Sets the pending cookie. |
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
| ACTION | `getQuote` (`/checkout`) | public | yes | 60 / min per IP | 16 KiB | no-store | Strict `QuoteInput` (`productId`, `sizeId`, `colourId`, `qty` 1–10 per item; up to 50 items and 10 extra codes). It never accepts prices. Returns the engine's breakdown plus the prices it used. An unavailable product, size, colour or extra gives `VALIDATION` with `items.<i>.<field>` / `addOnCodes.<i>` paths. |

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
