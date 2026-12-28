# ADR 0022: Per-route CSP, nonces on dynamic pages, and `'unsafe-inline'` scripts on static catalogue pages

- Status: accepted (prompt 15); the per-class extra sources, decision 7 and the `csp_enforce` blocker are superseded by ADR 0038 (2026-12-28)
- Related: security guide §3.1–3.4 (SEC-3.1 … SEC-3.4), ADR 0023 (bot protection), `server/http/security-headers.ts`, `proxy.ts`

## Context

The security guide asks for a nonce-based Content Security Policy with per-route variants: the store, checkout with PayHere, and admin with R2. It should start in report-only mode and switch to enforcing without a deploy. SEC-3.4 also requires catalogue pages (home, collections, products) to stay static or ISR, because they carry the SEO and the traffic (prompt 14, prompt 17 step 4).

A nonce has to be unique per response. A static or ISR page is rendered once and served to everyone, so it cannot carry one. Next.js's own inline bootstrap scripts (`self.__next_f.push(…)`) are inline scripts without a stable hash. A hash-based policy (SEC-3.4's first option) would need the build to compute and inject hashes for every streamed chunk, and Next 16 does not support that.

## Decision

1. **One CSP per route class**, chosen from the path in `policyFor()` (`server/http/security-headers.ts`). `proxy.ts` applies it on every request.

   | Class | Paths | Script policy | Extra sources |
   |---|---|---|---|
   | `api` | `/api/**` | `default-src 'none'` | none |
   | `human` | login, register, forgot/reset password, verify email (customer and admin) | nonce + `'strict-dynamic'` | Turnstile (`challenges.cloudflare.com`) |
   | `admin` | `/admin/**` | nonce + `'strict-dynamic'` | R2 endpoint |
   | `checkout` | `/checkout/**` | nonce + `'strict-dynamic'` | R2, PayHere `form-action` (sandbox or live origin only) |
   | `account` | `/account/**`, `/proof/**` | nonce + `'strict-dynamic'` | R2 |
   | `catalog` | `/`, `/collections/**`, `/pages/**`, `/feeds/**`, `/products/**` | `'self' 'unsafe-inline'` (no nonce) | R2 on product pages (configurator uploads) |
   | `store` | anything else | nonce + `'strict-dynamic'` | none |

   Unknown paths fall through to `store`, the strictest dynamic policy (deny by default, SEC-5.3).
2. **Every class keeps the rest of the policy strict:** `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `frame-src 'none'` (Turnstile only on the `human` class and, since ADR 0030, on pages with the shop footer), `form-action 'self'` (plus PayHere on checkout), `upgrade-insecure-requests`, and a `report-to` / `report-uri` pointing at `/api/csp-report`. Outside development there is never `*`, `https:` or `'unsafe-eval'` (SEC-3.2).
3. **Catalogue pages use `'self' 'unsafe-inline'` for `script-src`.** This is the accepted risk below. They render no user-supplied HTML: product copy is escaped by React, and JSON-LD goes through `jsonLd()`. Their only form that takes personal data is the footer's newsletter email (ADR 0030), and they set no session cookies. Customer and staff cookies are `HttpOnly`, so an injected script could not read them.
4. **Report-only first.** The `csp_enforce` setting (Admin → Settings → Security, default **off**) chooses between `Content-Security-Policy-Report-Only` and `Content-Security-Policy`. `proxy.ts` reads it through a 60-second cached edge setting (`server/lib/edge-settings.ts`), so flipping it takes effect within a minute and needs no deploy (SEC-3.1).
5. **Global headers** (§3.1) come from `lib/security-headers.mjs`. `next.config.mjs` applies them to every response, including static files: HSTS (2 years, `includeSubDomains`; add `preload` only after the owner submits the domain to the preload list), `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-site` and `X-Frame-Options: DENY`. `poweredByHeader` is off, and `x-middleware-subrequest` is stripped in `proxy.ts` (CVE-2025-29927).
6. **The admin panel reloads when staff cross between sign-in and the panel** (added 2026-12-19). A browser keeps the policy of the document it loaded, and in-app navigation (`<Link>`, `router.push`, a server action's redirect) doesn't load a new document. After signing in, the panel therefore ran on the sign-in page's policy, without R2. `AdminPolicyReload` (`components/layout`) loads the page once at that boundary, in both directions. We didn't add R2 to the sign-in policy: the classes stay as strict as they were.
7. **Turnstile on pages with the shop footer** (added 2026-12-20, ADR 0030): `catalog`, `account` and `/newsletter/**` also allow `challenges.cloudflare.com`, for the newsletter form. `checkout`, `admin`, `api` and unknown paths don't.

## Consequences

- **Blocker for `csp_enforce`: the storefront has the same problem and it is not fixed.** Home or collection → product (no R2: photo uploads fail), any page → checkout (no R2 or PayHere `form-action`) and checkout → sign-in or the footer form (no Turnstile) all keep the first page's policy. A reload there would empty the cart, which lives only in memory. `TODO`: keep the cart across page loads, then reload at these boundaries too. **Keep `csp_enforce` off until then.**
- **Accepted risk (signed off in `docs/security-audit.md`, R-1):** a stored or reflected XSS on a catalogue page would not be blocked by the CSP. The mitigations are React escaping, `react/no-danger` in ESLint, the `jsonLd()` helper, no user HTML anywhere, and strict CSP on every page that handles personal data or payments. Revisit when Next.js supports hash-based CSP for streamed inline scripts, or if a catalogue page ever renders user content (reviews, for example).
- Dynamic pages are rendered per request (the nonce makes them dynamic). Only the account, checkout, admin, auth and fallback pages are affected, and they were dynamic anyway.
- Adding a third-party script (analytics, pixel) means adding its exact origin in `security-headers.ts`, loading it with `next/script` and the nonce, and adding a test case in `middleware.csp.route.test.ts`.
- The owner must review the CSP report counts (Overview → Security) for a week before turning on `csp_enforce` (go-live checklist, prompt 18).
