---
paths:
  - "app/api/**"
  - "app/**/actions.ts"
  - "server/**"
  - "middleware.ts"
  - "next.config.*"
  - "wrangler.jsonc"
---

# Security Rules (summary of `docs/APP_SECURITY_GUIDELINES.md`; read the full guide for details)
- **Every endpoint and server action** follows the API contract (API-1…API-12):
  - method allowlist
  - same-origin check on writes (except the PayHere notify and cron routes, which use signatures)
  - `requireRole()` or a token check **before any work**
  - strict Zod schema and body-size limit
  - shared rate limiter
  - DTO response with `Cache-Control: private, no-store` for personal data
  - generic errors with a `requestId`
- **Bots and floods (guide §10):** every route and action calls the Workers rate-limit binding (`edgeLimit`) **before** touching the DB. The Postgres limiter is only for exact security counters. Signup, login, OTP send/resend, password reset and the contact form verify **Turnstile** server-side before any DB lookup. Catalogue reads are cached (`s-maxage`), and bad slugs 404 without a query. Never challenge or rate-limit `/api/payhere/notify` or `/api/cron/*`.
- **Server actions are public endpoints.** Validate and authorize inside each one, even if the button is hidden in the UI.
- **Object-level access:** look records up through the actor. Never trust an id from the client without checking ownership. Customer data is always scoped by `customer_id` from the session, so another customer's order number gives 404. Proof tokens are hashed 32-byte values compared in constant time, **and** need the owning customer's session.
- **Customer auth:** OTPs are HMAC-stored and expire after 10 minutes, with 5 attempts and resend limits. Responses are identical for existing and new emails. `returnTo` is validated against an allowlist. Session ids rotate on login and on password or email change. Never log OTP codes.
- **Middleware redirects are not security** (CVE-2025-29927). Authorize in the service and page.
- **Uploads:** browser → signed R2 PUT only. Verify the magic bytes, re-encode to strip EXIF/GPS, keep the bucket private, use signed short-lived downloads. No SVG uploads.
- **Output:** React escaping only. JSON-LD goes through `jsonLd()`. Validate URLs before putting them in `href`/`src` (`https:` or relative only). CSV exports escape formula prefixes (`= + - @`).
- **Secrets** live only in `server/config/env.ts` (validated). Never log them. Never put a secret in a `NEXT_PUBLIC_` variable or a client bundle.
- **Logging:** use the redacting logger. Never log request bodies, cookies, `Authorization`, tokens, signatures, email, phone, address or signed URLs.
- **New dependency?** Ask first, and give the purpose, maintenance status and size impact on the Worker bundle.
- When you add a route or action, update `docs/routes.md` (CI checks it).
