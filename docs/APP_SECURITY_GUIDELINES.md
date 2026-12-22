# Application Security Guidelines — Production Grade

**Project:** Secret Life (personalised photo frames & wall art, Sri Lanka)
**Stack:** Next.js 15 (App Router) · React 19 · TypeScript · PostgreSQL (Prisma/Drizzle) · Cloudflare R2 · PayHere · Auth.js
**Audience:** developers and AI coding agents (Claude Code)
**Companion documents:**
- `PAYHERE_SECURE_CHECKOUT.md`: payments, the order state machine, the PayHere notify handler and upload handling for orders. **That document wins for anything payment-related.**
- `SEO_GUIDELINES.md`: indexing, metadata and structured data.

Baseline standard: **OWASP ASVS 4.0 Level 2** and the **OWASP Top 10 (2021)**. Section numbers below are referenced in code reviews ("violates SEC-7.3").

---

## 0. Rules for the AI agent

1. **Secure by default.** Every new route, server action or page starts from the templates in §7 and §8. Don't hand-roll a variant.
2. **Never weaken a control** (CSP, auth checks, validation, rate limits, headers) to make a feature or test pass. Stop and explain the conflict.
3. **Never** add `dangerouslySetInnerHTML`, `eval`, `new Function`, raw SQL string concatenation, `NEXT_PUBLIC_` secrets, or wildcard CORS without explicit human approval recorded in the pull request.
4. **Every new dependency needs a justification** (what it does, weekly downloads, maintenance status, licence). Prefer the platform or an existing dependency.
5. **Write tests** for every authorization rule and validation schema you add.
6. If you're unsure whether something is safe, **choose the more restrictive option** and flag it in your summary.

---

## 1. Threat model (what we protect, and from whom)

| Asset | Why it matters | Main threats |
|---|---|---|
| Customer photos (families, children, couples) | Highly personal; misuse causes real harm | Order enumeration, leaked signed URLs, public bucket, staff misuse |
| Customer personal data (name, phone, address, email) | Privacy law (Sri Lanka PDPA 2022), trust | Data dumps through broken access control, logs, backups |
| Payments and order state | Direct financial loss | Fake "paid" states, price tampering, refund abuse (see payment doc) |
| Admin panel | Full control of the store | Credential stuffing, phishing, session theft, CSRF |
| Brand and domain | Reputation | Phishing emails spoofing the domain, defacement, SEO spam injection |
| Availability during peak occasions (Valentine's, Avurudu, December) | Lost sales | Bots, scraping, DoS, cost explosions from uploads |

**Actors:** anonymous visitors and bots, customers (guest, token-based), designers (staff), the owner (super-admin), PayHere (server-to-server), and attackers with stolen credentials.

---

## 2. Architecture boundaries

```
app/                      UI + thin route handlers / server actions (no business logic)
lib/server/               ← server-only: db, auth, services, payhere, storage, email, rate-limit
  env.ts                  validated env (zod), the ONLY place process.env is read
  db.ts                   ORM client
  auth.ts                 session + requireAdmin/requireRole
  dal/                    data access layer: every DB read/write goes through here
  services/               orders, products, proofs, uploads, refunds
lib/shared/               pure types, zod schemas, formatters (safe for client)
components/               client and server components (never import lib/server into "use client" files)
```

- **SEC-2.1** Every file in `lib/server/**` starts with `import "server-only";`.
- **SEC-2.2** Only `lib/server/env.ts` reads `process.env`. The app must fail to start if validation fails.
- **SEC-2.3** Data access layer (DAL) functions take an explicit `actor` (`{ type: "admin", id, role } | { type: "customer", orderToken } | { type: "system" }`) and **check authorization themselves**. Pages and actions never query the ORM directly.
- **SEC-2.4** DAL functions return **DTOs** (plain objects with only the fields the caller needs), never raw ORM rows. Example: the public order-status DTO has `{ number, stage, paymentStatus, items:[{name, sizeLabel}] }`, with no address, email or photo keys.
- **SEC-2.5** Server components must not pass secrets, full ORM objects or other customers' data as props to client components. Use React's `experimental_taintObjectReference` / `taintUniqueValue` on secrets and on user records as a safety net where it's supported.
- **SEC-2.6** Only `NEXT_PUBLIC_APP_URL` and analytics IDs may be public environment variables. Nothing else uses the `NEXT_PUBLIC_` prefix.

---

## 3. HTTP security headers and Content Security Policy

### 3.1 Global headers (every response)

| Header | Value |
|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` (add `preload` only after confirming that every subdomain, including mail and webmail, is HTTPS) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` (backs up `frame-ancestors 'none'`) |
| `Referrer-Policy` | `strict-origin-when-cross-origin` (`no-referrer` on token pages) |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` (switch checkout to `same-origin-allow-popups` if the PayHere JS popup SDK is used instead of the redirect) |
| `Cross-Origin-Resource-Policy` | `same-site` |
| `X-DNS-Prefetch-Control` | `off` on admin |

Also set `poweredByHeader: false` in `next.config.mjs`.

### 3.2 Content Security Policy (nonce-based, set in `middleware.ts`)

```ts
// middleware.ts
import { NextResponse, type NextRequest } from "next/server";

const PAYHERE = process.env.PAYHERE_MODE === "live" ? "https://www.payhere.lk" : "https://sandbox.payhere.lk";
const R2 = "https://*.r2.cloudflarestorage.com";

export function middleware(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isCheckout = req.nextUrl.pathname.startsWith("/checkout");
  const isAdmin = req.nextUrl.pathname.startsWith("/admin");

  const csp = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isCheckout ? ` ${PAYHERE}` : ""}`,
    `style-src 'self' 'unsafe-inline'`,               // Tailwind/Next inject styles; keep scripts strict instead
    `img-src 'self' data: blob:${isAdmin || isCheckout ? ` ${R2}` : ""}`,
    `font-src 'self'`,
    `connect-src 'self'${isAdmin || isCheckout ? ` ${R2}` : ""}`,
    `frame-src ${isCheckout ? PAYHERE : "'none'"}`,
    `form-action 'self'${isCheckout ? ` ${PAYHERE}` : ""}`,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
    `object-src 'none'`,
    `manifest-src 'self'`,
    `worker-src 'self' blob:`,
    `upgrade-insecure-requests`,
    `report-to csp`,
  ].join("; ");

  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("Reporting-Endpoints", `csp="/api/csp-report"`);
  return res;
}

export const config = {
  matcher: [{ source: "/((?!_next/static|_next/image|favicon.ico|brand/|placeholders/).*)", missing: [{ type: "header", key: "next-router-prefetch" }] }],
};
```

- **SEC-3.1** Roll a new CSP out as `Content-Security-Policy-Report-Only` for one week, review the reports, then enforce it.
- **SEC-3.2** **Third-party scripts** (Meta Pixel, Google Analytics) must be loaded with `next/script` and the nonce, and their exact domains added to `script-src`/`connect-src`/`img-src`. **Never** use `*`, `https:` or `'unsafe-eval'` in `script-src`. Load analytics only after cookie consent.
- **SEC-3.3** `/api/csp-report` stores reports with rate limiting, size limits (8 KB) and no personal data, and alerts on new violation types.
- **SEC-3.4** Rendering with a nonce makes pages dynamic. Product and collection pages that must stay static or ISR use a **hash-based** CSP (`script-src 'self' 'sha256-…'`) or `'self'` plus no inline scripts. JSON-LD (`type="application/ld+json"`) is a data block and doesn't need to be allowed in `script-src`. Choose per route and document the choice in `middleware.ts`.

### 3.3 CORS

- Default: **no CORS headers.** The site's API is same-origin only.
- The R2 bucket's CORS allows only `PUT` and `GET` from the exact production origins (plus the staging origin on the staging bucket), with `AllowedHeaders: content-type`.
- Never use `Access-Control-Allow-Origin: *` together with credentials. Never reflect the request's `Origin` back.

---

## 4. Authentication

### 4.1 Who logs in

| User | How they authenticate |
|---|---|
| Customers | **Accounts:** email + password, email OTP verification, separate customer sessions (§6). No 2FA; strong lockout and OTP limits instead. |
| Staff (owner, designer) | Auth.js with email and password plus **TOTP two-factor (required)**. Accounts are invite-only: there is **no public sign-up route**. |
| PayHere | `md5sig` verification (payment doc §7). |
| Scheduled jobs | Header `Authorization: Bearer <CRON_SECRET>` compared in constant time, plus the platform's cron signature where available. |

### 4.2 Password and two-factor rules (based on NIST SP 800-63B)

- Minimum **12 characters**, no composition rules, maximum 128. Reject the top 100k breached passwords (bundled list) or check Have I Been Pwned k-anonymity, server-side.
- Hash with **argon2id** (`memoryCost ≥ 19 MiB, timeCost ≥ 2, parallelism 1`). Never use MD5, SHA-1 or unsalted SHA-256 for passwords.
- **TOTP** (RFC 6238, 30 s, ±1 step), with the secret encrypted using `AUTH_ENCRYPTION_KEY` (AES-256-GCM). Provide 10 single-use **recovery codes**, stored hashed.
- **Login responses are generic** ("Invalid email or password"). The same timing and the same message apply whether or not the email exists.
- **Lockout and back-off:** 5 failures per account+IP in 15 minutes leads to a progressive delay and an alert to the owner. Never lock the account permanently (that lets attackers lock out the owner).
- **Password reset:** a 32-byte random token, stored hashed, valid for 30 minutes and single-use. All sessions are revoked after a reset. Responses are the same whether or not the email exists.
- **Invites:** the owner creates a staff account, which sends a single-use set-password link (48 h). The new staff member must enrol two-factor before reaching any admin page.

### 4.3 Sessions

- **Database sessions** (Auth.js `strategy: "database"`) so they can be revoked. The cookie is `__Host-session`, with `HttpOnly; Secure; SameSite=Strict; Path=/`.
- **Idle timeout 30 min, absolute timeout 8 h.** Rotate the session ID on login, on two-factor verification and on role change.
- Give the owner "Sign out all devices" and a "Sessions" view (device, IP, last active).
- **Never** store tokens or personal data in `localStorage` or `sessionStorage`. The client cart may live in `sessionStorage`, but only with product IDs and options, never photos or personal data.

---

## 5. Authorization (role-based access)

### 5.1 Role matrix

| Capability | owner | designer | customer (token) | public |
|---|:-:|:-:|:-:|:-:|
| View catalogue | ✓ | ✓ | ✓ | ✓ |
| Create order | – | – | – | ✓ (rate-limited) |
| View own orders / proofs, manage own account | – | – | ✓ (own session only) | – |
| Approve proof / request changes | – | – | ✓ (own proof token) | – |
| View order details, customer photos, shipping address | ✓ | ✓ | – | – |
| Download customer photos | ✓ | ✓ (audit-logged) | – | – |
| Move stage: start design, send proof, production, ship | ✓ | ✓ | – | – |
| Mark paid (cash on delivery / bank), refund, cancel paid order | ✓ | – | – | – |
| Products, occasions, sizes, frames, prices | ✓ | – | – | – |
| Staff accounts, settings, exports | ✓ | – | – | – |

### 5.2 Enforcement

```ts
// lib/server/auth.ts
export async function requireRole(...roles: Role[]): Promise<AdminActor> {
  const session = await getSession();                    // reads DB session, checks idle/absolute expiry
  if (!session || !session.mfaVerified) throw new HttpError(401);
  if (!roles.includes(session.user.role)) {
    await audit({ actor: session.user, action: "authz.denied", meta: { roles } });
    throw new HttpError(403);
  }
  return { type: "admin", id: session.user.id, role: session.user.role };
}
```

- **SEC-5.1** **Every** admin server action, route handler and admin page server component calls `requireRole(...)` **itself**. Middleware redirects (for user experience) are **not** a security boundary. A middleware bypass was exploited in Next.js in 2025 (CVE-2025-29927). Keep Next.js patched, and never rely on middleware alone.
- **SEC-5.2** Check object-level access in the data access layer: a designer can see any order, but token access means `order.public_token === token` (constant-time comparison).
- **SEC-5.3** Deny by default: new capabilities are owner-only until the matrix is updated.
- **SEC-5.4** Tests: for every admin action, check that an anonymous request gets 401 and a designer gets 403 where the matrix says so.

---

## 6. Customer access (amended: customer accounts)

> **Amendment:** customers now have accounts (prompt 03B):
> - email + password (argon2id, the same policy as staff)
> - email verified by a 6-digit OTP (HMAC-stored, 10-minute expiry, 5 attempts, 60 s resend cooldown, hourly caps per email and IP)
> - separate `__Host-sl_customer` sessions (`SameSite=Lax`, 14-day idle / 30-day absolute, rotated on login and credential change)
> - identical responses for existing and new emails (no account enumeration)
> - a validated `returnTo` (allowlisted relative paths only)
>
> Customer orders are reached through the session (`/account/orders/[number]`, scoped by `customer_id`). The guest order tokens below no longer apply. Proof tokens still exist, but they also require the owning customer's session.

### Previous design (superseded): guest access tokens

- Tokens are 32 random bytes (`crypto.randomBytes(32).toString("base64url")`), unique, stored **hashed** (SHA-256) in the database. Look them up by hash.
- There are separate tokens with separate lifetimes for: **order tracking** (valid until 90 days after delivery), **each proof** (valid until approved or 30 days), and **bank-slip upload** (7 days).
- Token pages: `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`. Never put the token in analytics events or error reports (scrub URLs).
- Lookup by order number requires **order number + phone number** and returns only the status DTO.
- Rate-limit all token endpoints by IP (§10), and use a shared 404 response for wrong tokens.

---

## 7. API routes and server actions (strict contract)

### 7.1 Rules for every endpoint

| # | Rule |
|---|---|
| API-1 | **Allow only the methods you need.** Export only the HTTP methods used. Next.js answers 405 for the rest. |
| API-2 | **Check the origin.** State-changing requests must carry an `Origin` header equal to `APP_URL` (except the PayHere notify and cron routes, which use signatures). |
| API-3 | **Authenticate and authorize first:** `requireRole()` or a token check before any other work. |
| API-4 | **Validate input strictly** with a Zod `.strict()` schema: reject unknown keys, set length limits on every string, set ranges on numbers, use enums for choices, and require UUIDs for IDs. |
| API-5 | **Limit body size:** JSON bodies ≤ 32 KB (512 KB for admin product saves); file bytes go straight to R2, never through our API. |
| API-6 | **Rate-limit** through the shared limiter (§10) with a per-route budget. |
| API-7 | **Return DTOs only,** never ORM objects. No internal IDs unless needed. |
| API-8 | **Handle errors safely:** a generic message plus a `requestId`. No stack traces, SQL errors or file paths in responses. |
| API-9 | **Cache deliberately:** personalised or authenticated responses are `Cache-Control: private, no-store`. Public catalogue reads may be cached. |
| API-10 | **Make writes repeatable:** writes that customers can retry (create order, approve proof) accept an idempotency key. |
| API-11 | **Audit:** every admin mutation writes `audit_log` (actor, action, entity, before/after, IP, user-agent). |
| API-12 | **No SSRF or open redirects:** never fetch a URL supplied by a user. Redirects go only to relative paths or an allowlist. |

**Server actions are public HTTP endpoints.** Anyone can call them with arbitrary arguments, even if the button is hidden. Apply API-2 through API-11 inside each action. Set `experimental.serverActions.allowedOrigins` to the production domains and `bodySizeLimit: "1mb"`.

### 7.2 Route handler template

```ts
// app/api/admin/orders/[id]/stage/route.ts
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/server/auth";
import { assertSameOrigin, rateLimit, jsonError, readJson } from "@/lib/server/http";
import { orders } from "@/lib/server/services/orders";

const Params = z.object({ id: z.string().uuid() });
const Body = z.object({ to: z.enum(["designing", "proof_sent", "production"]), note: z.string().max(500).optional() }).strict();

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);                                       // API-2
    const actor = await requireRole("owner", "designer");        // API-3
    await rateLimit(`admin:${actor.id}`, 120, "1 m");            // API-6
    const { id } = Params.parse(await ctx.params);               // API-4
    const body = Body.parse(await readJson(req, 32_768));        // API-4/5
    const dto = await orders.moveStage(actor, id, body);         // authz + audit inside the service
    return Response.json(dto, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return jsonError(e);                                         // API-8: maps ZodError→400, HttpError→status, else 500 + requestId
  }
}
```

### 7.3 Server action template

```ts
"use server";
export async function approveProof(input: unknown) {
  const { token, decision, note } = ApproveProofInput.parse(input);   // strict schema
  await assertActionOrigin();                                          // reads headers()
  await rateLimit(`proof:${ipFromHeaders()}`, 20, "10 m");
  return proofs.decide({ type: "customer", proofToken: token }, decision, note); // returns a DTO
}
```

### 7.4 Route inventory

Keep this table current. CI fails if a route exists in `app/api/**` but is missing from `docs/routes.md`.

| Route | Methods | Auth | Origin check | Rate limit | Notes |
|---|---|---|---|---|---|
| `server action createOrder` | POST | public | ✓ | 10/h IP, 5/h phone | payment doc §5 |
| `/api/uploads/sign` | POST | cart session or order token | ✓ | 60/h IP, 30/order | issues R2 signed PUT |
| `/api/orders/[token]/status` | GET | token | – | 60/min IP | status DTO only |
| `/api/proof/[token]` | GET, POST | proof token | POST ✓ | 20/10 min IP | |
| `/api/payhere/notify` | POST | md5sig | exempt | 120/min global | payment doc §7 |
| `/api/cron/*` | POST | `CRON_SECRET` | exempt | – | jobs: expiry, reconciliation, retention |
| `/api/csp-report` | POST | public | exempt | 30/min IP | 8 KB max |
| `/api/admin/**` | varies | role per matrix | ✓ | 120/min per admin | audited |

---

## 8. Input handling and output encoding

- **XSS**
  - React escapes text by default. Keep it that way.
  - `dangerouslySetInnerHTML` is **banned** except for JSON-LD, which must use the safe serializer below. This matters because product descriptions entered by admins end up inside JSON-LD.
    ```ts
    export const jsonLd = (data: unknown) =>
      JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    // <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(obj) }} />
    ```
  - **Never** render user-supplied URLs into `href`/`src` without an allowlist of `https:` or relative paths (this blocks `javascript:` links).
  - Rich text (if ever added): sanitize with DOMPurify on the server, with a tight allowlist.
- **SQL injection:** use only ORM query builders or tagged-template raw queries (`sql\`… ${value}\``). **No string concatenation of SQL.** Validate the column and sort names that dynamic sorting accepts against an enum.
- **Header and email injection:** strip `\r\n` from any value that goes into email headers (subject, name). Use the email provider's API, not raw SMTP strings.
- **Mass assignment:** never `prisma.x.update({ data: body })`. Map validated fields explicitly.
- **Numbers and money:** integers in cents (payment doc §4). Use `Number.isSafeInteger` checks. No floats for money.
- **File names:** never use them for storage paths. Strip control characters before displaying, and cap display length at 120 characters.
- **Phone and WhatsApp links:** build `wa.me` and `tel:` links from validated numbers only.

---

## 9. File uploads (summary; full rules in the payment doc §13)

- Files go straight to a **private** R2 bucket through signed PUT URLs that expire in 5 minutes, with the content type and exact length locked.
- After upload, the server checks the real file type, re-encodes with `sharp` (which strips EXIF/GPS), stores a hash and dimensions, and rejects anything that isn't an allowed image or PDF.
- **No SVG uploads.** After real product photos replace the placeholders, remove `dangerouslyAllowSVG` from `next.config.mjs`.
- Admin downloads use signed GET URLs (10 min, `Content-Disposition: attachment`). Downloads are audit-logged.
- Quotas: maximum photos per order item, maximum total bytes per order, and an upload rate limit per IP, which stops storage-cost attacks.
- `next.config.mjs` → `images.remotePatterns` lists **only** our own asset hosts. No wildcards.

---

## 10. Rate limiting and bot protection

**Goal:** a bot request should be stopped as early and as cheaply as possible. The order of cost is: Cloudflare edge (free) → Worker (counts towards the Workers request quota) → Neon database (compute hours) → email/R2 (money per message or per GB). Each layer below filters for the next one.

### 10.1 Layer 1: Cloudflare edge (dashboard settings, no code, Free plan features)
- [ ] **Free Managed Ruleset** stays on (it's on by default).
- [ ] **Custom WAF rules** (Security → WAF → Custom rules):
  1. **Block scanner paths** we never serve: `/wp-admin*`, `/wp-login.php`, `/xmlrpc.php`, `/.env*`, `/.git*`, `/phpmyadmin*`, `*.php`. These are most of the junk traffic on a new domain.
  2. **Managed Challenge on `/admin*` and `/api/admin/*`** when the country is not `LK` (allowlist the owner's travel countries if needed).
  3. **Skip/allow `/api/payhere/notify` and `/api/cron/*`** so no challenge ever blocks PayHere's server-to-server call (those routes are already protected by md5sig and the cron secret).
- [ ] **One rate limiting rule** (the Free plan includes one): `/api/*` POST, more than 30 requests in 10 s per IP → block for 60 s. Exclude `/api/payhere/notify`.
- [ ] **Bot Fight Mode:** turn on **only after testing** that a sandbox PayHere notify still reaches `/api/payhere/notify`. Bot Fight Mode can't be skipped by custom rules, so if it ever challenges PayHere, turn it off and rely on rules 1–3.
- [ ] **AI crawler blocking** (Security → Bots → block AI bots): optional; it does not affect Googlebot or Bing.
- [ ] Check **Security → Events** weekly for the first month and add rules for what you see.

### 10.2 Layer 2: in the Worker, before any database work
- **Use the Workers Rate Limiting binding** (`ratelimits` in `wrangler.jsonc`) as the **first** limiter. It needs no Redis or database, so a flood never reaches Neon. Its counters are per Cloudflare location and approximate, which is fine for flood control.
- Key by `CF-Connecting-IP` (only that header; never `X-Forwarded-For`) plus the route group:

| Binding | Applies to | Limit |
|---|---|---|
| `RL_AUTH` | signup, login, OTP send/verify, password reset | 10 / 60 s per IP |
| `RL_WRITE` | create order, upload presign, retry payment, contact form | 20 / 60 s per IP |
| `RL_API` | all other `/api/*` and server actions | 100 / 60 s per IP |

- The **Postgres limiter** (`rate_limits` table) is kept **only** for exact, low-volume security counters that must be precise: login failures per email, OTP attempts and resends per email, retry payment per order. It runs **after** the edge limiter has passed.
- Rejections return `429` with `Retry-After`, are counted in metrics, and are **not** logged one by one (to avoid log floods).

### 10.3 Layer 3: Cloudflare Turnstile (on by default, not "if abuse appears")
- Required on **signup, OTP resend, login, password reset, the contact form and the newsletter sign-up**. These send email, and an OTP endpoint without a CAPTCHA can be abused to email-bomb strangers and burn the Resend quota.
- Verify the token server-side (`siteverify`) **before** any DB lookup. Turnstile is invisible for most real visitors.
- Not needed on checkout itself: the customer is already logged in and verified.

### 10.4 Keep bot traffic away from the database
- **Catalogue pages are static or ISR-cached** (`revalidate`), and public catalogue API responses send `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`. A bot crawling 10,000 product URLs should hit the Cloudflare cache, not Neon.
- **Unknown slugs return 404 without a DB query** when the slug fails its Zod format check. Cache valid 404s for 60 s.
- Pages with personal data stay `private, no-store` (they need a session, and unauthenticated requests are rejected before the DB).
- **Neon:** set the compute **autoscaling maximum** to a small size (e.g. 1 CU), keep scale-to-zero on, and use the pooled connection. A flood then slows down instead of scaling up the bill.

### 10.5 Cost alarms (so a flood is noticed in hours, not at month end)
- Cloudflare: billing/usage notifications for Workers requests and R2 operations.
- Neon: usage alert on compute hours.
- Resend: daily sending cap; alert at 80 %.
- App: an outbox alert when 429s exceed 1,000 in 10 minutes, or OTP sends exceed 50 per hour.

### 10.6 What not to do
- Don't rate-limit or challenge verified search engine bots on public pages (SEO).
- Don't rely on `robots.txt`: bad bots ignore it.
- Don't put the Postgres limiter in front of public traffic: counting a flood in the database is itself a database flood.

---

## 11. Data protection and privacy

- **In transit:** HTTPS everywhere (TLS 1.2+, provided by the hosting platform). Plain HTTP redirects to HTTPS. The database connection uses `sslmode=require`.
- **At rest:** managed Postgres and R2 encrypt data at rest. Additionally encrypt the **TOTP secrets** and **PayHere App secret** at the application level (AES-256-GCM, key in env). Don't add field-level encryption elsewhere unless there's a clear reason. It breaks search and adds key-management risk.
- **Minimization:** collect only what fulfilment needs. No date of birth, no ID numbers. Analytics get no personal data.
- **Retention:**
  - photos and proofs: 15 days after shipping, 7 days after cancelling (ADR 0027)
  - photos never ordered: when removed from the cart, or 7 days after its last change
  - bank slips: 1 year
  - order records: 7 years (accounting); anonymize the address after 2 years
  - logs: 30 days
  - backups: 7–30 days
- **Sri Lanka Personal Data Protection Act No. 9 of 2022:**
  - a privacy notice at checkout and on the privacy policy page
  - consent text at photo upload
  - a contact address for data requests
  - a documented process to export or delete one customer's data within 30 days
  - a breach-response process (§14.3)
- **Staff access:** designers see photos and addresses only for orders in active stages. Exports are owner-only and audit-logged.
- **Backups:** encrypted, access-restricted, and restore-tested every quarter.

---

## 12. Secrets management

- Production secrets live only in the hosting provider's encrypted environment settings, or in a VPS `.env` with `chmod 600` and owned by the app user.
- `.env*` files are in `.gitignore`. CI runs **gitleaks** (or GitHub secret scanning with push protection) on every push.
- **Separate secrets per environment** (dev, staging, production). Production secrets never go on developer laptops.
- **Rotation:** immediately on exposure or staff departure. Otherwise yearly for `AUTH_SECRET`, `CRON_SECRET`, R2 keys and PayHere App credentials. Document the steps in `docs/runbooks/rotate-secrets.md`.
- **Least privilege:** the R2 key is scoped to one bucket with object read/write only. The database app user has no superuser or DDL rights in production; migrations run with a separate migration user.

---

## 13. Dependencies, build and supply chain

- Commit the lockfile. CI and production install with `npm ci`.
- Turn on **Dependabot** (or Renovate). Merge security updates within **7 days** (critical: 48 hours).
- CI runs `npm audit --omit=dev --audit-level=high`. Failures block deployment.
- **Keep Next.js and React on the latest patch release.** Subscribe to the Next.js security advisories.
- Pin GitHub Actions to commit SHAs. Use minimal `permissions:` in workflows. Never print secrets in CI logs.
- Review every new package (§0.4). Avoid packages with install scripts unless they're well-known (`sharp` is fine).
- Use `next build` output only. No source maps in production for server code, and client source maps uploaded privately to the error tracker only (not served publicly).

---

## 14. Logging, monitoring and incident response

### 14.1 Logging

- Structured JSON logs with `requestId`, `route`, `actorType`, `actorId`, `orderNumber` and `latencyMs`.
- **Redact** at the logger level: `authorization`, `cookie`, `set-cookie`, `password`, `token`, `md5sig`, `email`, `phone`, `address`, `card_*`, signed URL query strings.
- Security events are always logged: login success and failure, two-factor failure, authz denied, rate-limit hit, CSP report, webhook signature failure, admin mutations, exports, photo downloads.

### 14.2 Monitoring and alerts

- Error tracking (e.g. Sentry) with personal-data scrubbing on and request bodies off.
- Uptime checks on `/`, a product page and `/api/health` (which returns `{ok:true}` only, with no version info).
- **Alerts to the owner** (email or WhatsApp) for:
  - repeated login failures, a new admin login from a new country or device
  - payment anomalies (payment doc §16)
  - error-rate spikes, a spike in upload volume, a new type of CSP violation
  - certificates expiring in less than 14 days

### 14.3 Incident response (keep in `docs/runbooks/incident.md`)

1. **Contain:** rotate the affected secrets, revoke all sessions, disable the affected route behind a feature flag, and put the store in maintenance mode if needed.
2. **Assess:** use the audit log and access logs to find what data was touched and whose.
3. **Notify:** the owner immediately. Notify affected customers and the Data Protection Authority as required by the PDPA. Notify PayHere if payments are involved.
4. **Fix and review:** patch it, add a regression test, write a short post-incident note.

---

## 15. Infrastructure and domain

### 15.1 Hosting

- **Vercel:** the Pro plan (commercial use). Turn on deployment protection for preview deployments (previews must not be public, and must use staging data and the PayHere sandbox only). Pick a function region near the database (Singapore or Mumbai).
- **VPS (if chosen):**
  - Ubuntu LTS with unattended security upgrades, SSH key login only (no root login), a `ufw` firewall allowing only 22, 80 and 443, and `fail2ban`.
  - The app runs in Docker as a **non-root** user, behind Caddy or Nginx with automatic TLS.
  - Postgres is **not exposed** to the internet: localhost or a private network only.
  - Nightly off-site backups.
  - Optionally put Cloudflare in front for DDoS protection and the web application firewall (WAF).

### 15.2 Domain and email (the client's domain)

- **Redirects:** one canonical host (`https://www.secretlife.lk`). The apex and `http` versions get permanent `308` redirects to it.
- **DNS:** turn on DNSSEC if the registrar supports it. Add a **CAA** record limiting certificate issuers (for example `letsencrypt.org`, plus the platform's issuer). Turn on registrar lock and two-factor login on the registrar account.
- **Email authentication:** this stops phishers from sending "pay here" emails as the shop.
  - **SPF** includes only the actual senders (the hosting mail server and the transactional email provider).
  - **DKIM** is on for both senders.
  - **DMARC** starts at `p=none` with reports, moves to `quarantine`, then to `reject` within about 4 weeks.
- Transactional email goes from a subdomain (`mail.secretlife.lk`) so its reputation is separate from the client's personal inbox.

---

## 16. Next.js-specific checklist

- [ ] `poweredByHeader: false`; `reactStrictMode: true`.
- [ ] `images.remotePatterns` contains exact hosts only. `dangerouslyAllowSVG` is removed once real photos are in place.
- [ ] `experimental.serverActions.allowedOrigins` lists the production domains. A `bodySizeLimit` is set.
- [ ] Every `lib/server/**` file imports `server-only`. No server module is imported into `"use client"` files (enforce with an ESLint `no-restricted-imports` rule).
- [ ] Personalised routes: `export const dynamic = "force-dynamic"`, fetches with `cache: "no-store"`, and `Cache-Control: private, no-store`. **Never** use ISR or `unstable_cache` for anything containing personal data.
- [ ] `revalidatePath`/`revalidateTag` are called only from authenticated admin actions.
- [ ] Custom `error.tsx`/`not-found.tsx` pages leak nothing. Production builds don't expose stack traces.
- [ ] The `x-middleware-subrequest` header is stripped at the edge or proxy (defence in depth for CVE-2025-29927), and the Next.js version is at or above the patched release.
- [ ] Draft-mode and preview routes need an admin session.

---

## 17. Security testing and CI pipeline

| Stage | Tooling | Blocks deployment? |
|---|---|---|
| Lint | ESLint (`eslint-plugin-security`, `no-restricted-imports`, `react/no-danger`) | Yes |
| Type check | `tsc --noEmit` (strict) | Yes |
| Unit and integration tests | Vitest: schemas, authz matrix (§5.4), DAL access checks, payment tests (payment doc §17) | Yes |
| Secret scan | gitleaks | Yes |
| Dependency audit | `npm audit --audit-level=high` | Yes |
| End-to-end tests | Playwright: checkout, admin login + two-factor, role denials, token pages | Yes |
| Header and CSP check | Playwright assertion on headers for `/`, `/products/*`, `/checkout`, `/admin` | Yes |
| Dynamic scan (DAST) | OWASP ZAP baseline against staging, weekly | Report only, triaged weekly |
| Manual review | This checklist before each release that touches auth, payments or uploads | Yes |

Before launch, do a **manual penetration test pass** on staging:
- order-token enumeration
- IDOR (changing IDs to reach other records) on every admin route
- mass assignment on product save
- upload type confusion
- notify forgery
- CSRF on admin actions
- session fixation
- password reset abuse

---

## 18. Go-live security checklist

- [ ] All CI gates are green. The penetration test findings are fixed or accepted in writing by the owner.
- [ ] The CSP is **enforced** (not report-only) with zero unexpected violations for 7 days.
- [ ] Every admin account has two-factor login. The default, test and seed accounts are deleted.
- [ ] Production, staging and development secrets are separate. No production secrets exist in CI logs or repository history (gitleaks run on full history).
- [ ] The R2 bucket is private and its CORS is limited to production origins. Retention jobs are scheduled.
- [ ] Database backups are on and restore-tested. The app's database user has least privilege.
- [ ] The domain redirects to the canonical host. HSTS is on. SPF, DKIM and DMARC are published. The CAA record is set.
- [ ] Alerts reach the owner (tested). The incident runbook exists, and the owner knows how to trigger maintenance mode.
- [ ] Privacy policy, terms, refund policy and photo consent text are published.
- [ ] Next.js is on the latest patch release. `npm audit` is clean at high and critical level.
