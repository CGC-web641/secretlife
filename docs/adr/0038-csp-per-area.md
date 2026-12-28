# ADR 0038: One CSP allowance set per area, so in-app navigation can't break uploads or payment

- Status: accepted (2026-12-28)
- Supersedes: the per-class "Extra sources" in ADR 0022 decision 1, decision 7, and its first consequence (the `csp_enforce` blocker)
- Related: ADR 0022 (per-route CSP), ADR 0030 (newsletter Turnstile), `server/http/security-headers.ts`, `server/http/__tests__/middleware.csp.route.test.ts`

## Context

The owner switched `csp_enforce` on. Customers then found that photo uploads on a product page failed the first time and worked after a reload. The browser console said the PUT to R2 was blocked by `connect-src 'self'`, on a document loaded from `/`.

A browser applies the CSP of the document it loaded. Next.js moves between pages inside that document (`<Link>`, `router.push`, a server action's `redirect`). A shopper who opens the home page and taps a product therefore runs the product page under the home page's policy, which had no R2. ADR 0022 predicted this and asked to keep `csp_enforce` off until it was fixed. The same gap hit:

- sign-in → checkout (server action redirect): no PayHere `form-action`, so card payment would be blocked once PayHere is on;
- any shop page → checkout or account: no R2 for bank-slip uploads;
- checkout → a page with the newsletter form: no Turnstile.

ADR 0022's suggested fix was to force a full page load at each boundary. That would make every product click from the home page a full load, and needs the cart persisted first.

## Decision

`policyFor()` gives every page in an **area** the allowances any page in that area needs. Only whether a page gets a nonce still differs per page (static/ISR pages can't carry one, ADR 0022).

| Area | Paths | Extra sources |
|---|---|---|
| shop | everything except `/admin/**` and `/api/**` | R2 (`connect-src`, `img-src`), PayHere `form-action` (when card payments are on), Turnstile |
| admin | `/admin/**`, including its sign-in pages | R2, Turnstile; never PayHere |
| api | `/api/**` | none (`default-src 'none'`) |

Why this costs little:

- **R2** is the exact account endpoint (`https://<account>.r2.cloudflarestorage.com`), never a wildcard. A request there succeeds only with a URL we signed, so an injected script can't use it to send data anywhere it controls.
- **PayHere in `form-action`** only lets a page post a form to PayHere's hosted checkout, which takes no data from us that we didn't sign.
- **Turnstile in `script-src`** is ignored on nonce pages by CSP3 browsers (`'strict-dynamic'` drops host sources). On static pages it was already allowed (ADR 0030).
- Apart from that Turnstile origin, `script-src` doesn't change, and neither do `default-src`, `frame-ancestors`, `object-src` or `base-uri`.

## Consequences

- Product-page uploads, checkout uploads and payment, and the newsletter form work however the visitor arrived, with `csp_enforce` on.
- `AdminPolicyReload` (ADR 0022 decision 6) is no longer needed for R2, as the admin sign-in pages now allow it. It stays: it is harmless and also gives the panel a fresh document after sign-in.
- Moving from an admin page to a shop page in-app would still lack PayHere, so admin links into the shop are plain `<a>` links (a full page load): "View store" opens a new tab, and Admin → Reviews links to products with `<a>`.
- The security guide's §3.2 example lists R2 for admin and checkout only. This ADR is the reason the code differs.
- A future third-party origin needed by one shop page must be added for the whole shop area, with a test in `middleware.csp.route.test.ts`.
