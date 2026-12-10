# Secret Life — Backend Architecture

**Status:** approved baseline v1 · **Owner:** lead developer
**Read with:** `APP_SECURITY_GUIDELINES.md`, `PAYHERE_SECURE_CHECKOUT.md`, `SEO_GUIDELINES.md`

> **Amendment (2026-12-10): customer accounts.** Customer accounts are now required to check out: email + password + name + address, with the email verified by a 6-digit OTP, and the phone collected per order. There's no guest checkout. Customer and staff identities are fully separate (tables, cookies, guards, login pages). Sections 1 and 5 below are updated; where any other section still describes guest checkout or link-only access, `CLAUDE.md` and prompt 03B win. The full table map is in `docs/db-schema.md`.

---

## 1. What the backend must do

Secret Life sells **personalised photo frames** and **ready-made wall art** in Sri Lanka:

1. **Catalogue:** occasions, products, frame sizes, colours, add-ons.
2. **Checkout (signed-in customers only):** customers upload photos, enter personalisation text, choose a saved delivery address, give a phone number and an occasion date, then pay by card (PayHere), cash on delivery or bank transfer.
3. **Studio workflow:**
   - new order
   - designing
   - proof sent to the customer, who approves it or asks for changes
   - printing and framing
   - shipped with tracking
4. **Customer accounts:** sign-up with email OTP verification, login, password reset, saved addresses, order history and tracking, proof approval, bank-slip upload, data export and account deletion. Proof links still carry a hashed token **and** need the owning customer's session.
5. **Admin:** staff login with 2FA and roles, catalogue management, an order pipeline, a dashboard, an audit log and settings.
6. **Background jobs:**
   - expire unpaid orders
   - reconcile payments with PayHere
   - delete photos after the retention period
   - send reminders and alerts

**Scale:** about 10k visitors and 30–40 orders a month, with peaks around Valentine's, Avurudu and December. **Budget:** about $5/month of fixed infrastructure.

---

## 2. Stack decisions

| Concern | Choice | Why |
|---|---|---|
| Runtime / hosting | **Next.js 15 on Cloudflare Workers** via `@opennextjs/cloudflare` (Workers Paid, $5/mo) | Cheapest option with no server to maintain; DNS and R2 are on the same Cloudflare account |
| Database | **PostgreSQL on Neon** (free tier, Singapore region) | Relational data, transactions, JSONB |
| ORM | **Drizzle ORM** + `drizzle-kit` migrations | Small bundle (Worker size limits), SQL-first, works with the Neon serverless driver and PGlite |
| DB driver | `@neondatabase/serverless` (WebSocket `Pool` for transactions) in production; **PGlite** in tests | Workers-compatible; tests need no Docker |
| File storage | **Cloudflare R2** (private buckets); signed URLs created with `aws4fetch` | No egress fees, fits the Workers runtime |
| Image processing | WebAssembly image library (e.g. `@cf-wasm/photon` or jSquash), behind the `ImageProcessor` interface | `sharp` can't run on Workers |
| Validation | **Zod** (schemas shared with UI forms) | One source of truth |
| Auth (staff only) | Custom DB sessions + `hash-wasm` (argon2id) + `otpauth` (TOTP) | Runs on Workers; simple and auditable |
| Email | **Resend** HTTP API (or Postmark) | Works through `fetch` |
| Payments | **PayHere** Checkout API + notify handler | See `PAYHERE_SECURE_CHECKOUT.md` |
| Rate limiting | `RateLimiter` interface; Postgres fixed-window implementation | Consistent; fine at this scale |
| Scheduled jobs | Cloudflare **Cron Triggers** → custom worker `scheduled()` handler → job runner | No extra service |
| Observability | Structured JSON logs + Sentry (`@sentry/cloudflare` / `@sentry/nextjs`) | Errors with personal data scrubbed |
| Tests | **Vitest** (unit + integration with PGlite), **Playwright** (end-to-end) | Fast, runs on Windows |

**Portability rule:** anything specific to the hosting platform (storage, image processing, cron entry, environment access) sits behind an **adapter interface**. Moving to a VPS means changing these adapters only:
- `ImageProcessor` → sharp
- cron → a system cron calling `/api/cron/*`
- the env loader → read `process.env`

---

## 3. Layered architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│  app/  (Next.js routes, pages, server actions, route handlers)       │  ← thin: parse → authorize → call service → map result
├──────────────────────────────────────────────────────────────────────┤
│  server/modules/<module>/service.ts   business rules, transactions   │  ← no HTTP, no framework imports
│  server/modules/<module>/repo.ts      Drizzle queries (DAL)          │  ← the only place that touches tables
│  server/modules/<module>/schemas.ts   Zod input/output (DTOs)        │
├──────────────────────────────────────────────────────────────────────┤
│  server/lib/*        errors, logger, money, time, tokens, crypto,    │
│                      audit, rate-limit, http helpers                 │
│  server/adapters/*   storage · image · email · payhere · clock ·     │
│                      random · rateLimitStore   (interface + impl +   │
│                      fake for tests)                                 │
│  server/db/*         client, schema, migrations, seed                │
└──────────────────────────────────────────────────────────────────────┘
```

**Rules**
- **R-1** Route handlers and server actions are thin. They validate the input shape, call `requireRole`/token checks, call **one** service method, and map errors to responses.
- **R-2** Services hold all business logic. They get dependencies through a `Ctx` object (`ctx.db`, `ctx.storage`, `ctx.email`, `ctx.clock`, `ctx.log`, `ctx.actor`, …) and never import singletons. This is what makes them testable.
- **R-3** Repositories (`repo.ts`) are the only code that imports Drizzle table objects. A repository may only be called by its own module's service. Other modules call the **service**.
- **R-4** Services return **DTOs** (plain objects), never Drizzle rows.
- **R-5** Every write that changes the state of money, orders, catalogue or users writes an `audit_log` row in the **same transaction**.
- **R-6** Side effects (emails, alerts) are **not** sent inside transactions. Services insert `outbox` rows, and the notifications module delivers them (transactional outbox pattern).
- **R-7** All `server/**` files start with `import "server-only";`. Nothing in `server/**` is imported by `"use client"` files (an ESLint rule enforces this).

### 3.1 Context object

```ts
// server/context.ts
export interface Ctx {
  db: Db;                       // Drizzle instance (Neon pool in prod, PGlite in tests)
  env: Env;                     // validated config
  storage: StorageAdapter;      // R2 (prod) | memory (tests)
  image: ImageProcessor;        // wasm (prod) | fake (tests)
  email: EmailAdapter;          // resend (prod) | memory (tests)
  payhere: PayHereClient;       // http (prod) | fake (tests)
  rateLimit: RateLimiter;
  clock: Clock;                 // now(): Date — fake clock in tests
  random: Random;               // uuid(), token(bytes) — deterministic in tests
  log: Logger;                  // redacting JSON logger
  actor: Actor;                 // { type:'anonymous' } | { type:'customer', orderId } | { type:'admin', id, role } | { type:'system', job } | { type:'payhere' }
  requestId: string;
  ip?: string;
}
export function buildCtx(opts: { env: Env; actor?: Actor; requestId?: string; ip?: string }): Ctx;
```

Route handlers get a context from `getRequestCtx()`, which reads Cloudflare bindings through `getCloudflareContext()`, the session cookie and request headers. Tests use `createTestCtx()` from `tests/setup`.

---

## 4. Folder structure

```
secretlife/
├─ app/
│  ├─ (store)/ …                     storefront pages (existing UI)
│  ├─ (checkout)/checkout/ …         checkout + success (existing UI)
│  ├─ order/[token]/page.tsx         customer order tracking
│  ├─ proof/[token]/page.tsx         proof approval
│  ├─ admin/ …                       admin pages (existing UI) + login, 2fa, settings, audit
│  ├─ api/
│  │  ├─ payhere/notify/route.ts
│  │  ├─ uploads/sign/route.ts
│  │  ├─ uploads/complete/route.ts
│  │  ├─ orders/[token]/status/route.ts
│  │  ├─ csp-report/route.ts
│  │  ├─ cron/[job]/route.ts          (VPS fallback; Workers uses scheduled())
│  │  └─ health/route.ts
│  ├─ sitemap.ts · robots.ts · opengraph-image.tsx
│  └─ feeds/products.xml/route.ts      (app/ holds routes only: thin pages compose features; ADR 0004)
├─ features/                         frontend behaviour, one folder per feature; index.ts is the only public entry
│  ├─ cart/          CartProvider, CartDrawer, delivery.ts
│  ├─ catalog/       data.ts (helpers over shared/mock-data until the catalog service), ProductCard, ProductGallery, CollectionGrid, FrameSizeGuide
│  ├─ configurator/  ProductConfigurator
│  ├─ uploads/       PhotoDropzone, types.ts
│  ├─ checkout/      CheckoutFlow
│  ├─ orders/        data.ts (helpers over shared/mock-data until the orders service), OrdersBoard
│  ├─ catalog-admin/ ProductsManager, CategoriesManager, OptionsManager
│  └─ newsletter/    NewsletterForm
├─ components/
│  ├─ ui/            feature-free primitives: Logo, SectionHeading, admin.tsx (Modal, PageHeader, Toggle, Stat), useDismiss
│  └─ layout/        site chrome: AnnouncementBar, Header, Footer, WhatsAppButton, AdminSidebar
├─ lib/                              feature-free UI helpers: format.ts, site.ts, json-ld.ts (rendered by components/ui/JsonLd)
├─ server/
│  ├─ config/env.ts                  zod-validated env (bindings + vars)
│  ├─ context.ts                     Ctx + buildCtx + getRequestCtx
│  ├─ db/
│  │  ├─ client.ts                   createDb(env) | createTestDb()
│  │  ├─ schema/                     one file per module: auth.ts catalog.ts orders.ts payments.ts media.ts proofs.ts notifications.ts system.ts
│  │  ├─ migrations/                 drizzle-kit output (committed)
│  │  └─ seed.ts                     dev/staging seed (never runs in prod)
│  ├─ lib/                           errors.ts http.ts logger.ts money.ts time.ts tokens.ts crypto.ts audit.ts outbox.ts pagination.ts
│  ├─ adapters/
│  │  ├─ storage/{types,r2,memory}.ts
│  │  ├─ image/{types,wasm,fake}.ts
│  │  ├─ email/{types,resend,memory}.ts
│  │  ├─ payhere/{types,http,fake}.ts
│  │  ├─ rate-limit/{types,postgres,memory}.ts
│  │  └─ clock.ts · random.ts
│  └─ modules/
│     ├─ auth/        service.ts repo.ts schemas.ts password.ts totp.ts session.ts guards.ts actions.ts __tests__/
│     ├─ catalog/     service.ts repo.ts schemas.ts actions.ts __tests__/
│     ├─ pricing/     engine.ts schemas.ts __tests__/
│     ├─ uploads/     service.ts repo.ts schemas.ts verify.ts __tests__/
│     ├─ checkout/    service.ts repo.ts schemas.ts actions.ts __tests__/
│     ├─ payments/    service.ts repo.ts schemas.ts payhere.ts notify.ts __tests__/
│     ├─ orders/      service.ts repo.ts schemas.ts state-machine.ts actions.ts __tests__/
│     ├─ proofs/      service.ts repo.ts schemas.ts actions.ts __tests__/
│     ├─ notifications/ service.ts templates/ __tests__/
│     ├─ jobs/        runner.ts jobs/*.ts __tests__/
│     ├─ dashboard/   service.ts __tests__/
│     ├─ settings/    service.ts repo.ts schemas.ts __tests__/
│     └─ seo/         service.ts __tests__/
├─ shared/                           client-safe: schemas (form zod), types, constants, format.ts, mock-data/ (UI + dev seed)
├─ worker/index.ts                   custom Worker entry: OpenNext fetch + scheduled() → jobs runner
├─ middleware.ts                     CSP nonce, security headers, admin redirect (UX only)
├─ tests/
│  ├─ setup/  test-db.ts (PGlite + migrations) · test-ctx.ts · factories.ts · fakes.ts · http.ts
│  ├─ ui/     *.ui.test.tsx (Vitest + jsdom + Testing Library)
│  └─ e2e/    *.spec.ts (Playwright; visual-smoke baselines in *-snapshots/)
├─ docs/      guidelines, progress/, routes.md, adr/
├─ drizzle.config.ts · wrangler.jsonc · open-next.config.ts · vitest.config.ts · playwright.config.ts
└─ .github/workflows/ci.yml · deploy.yml
```

---

## 5. Data model (summary; the authoritative version is in prompt 02)

All IDs are `uuid` (v4) and all timestamps `timestamptz` (UTC). Money is `integer` cents (LKR).

| Area | Tables |
|---|---|
| Auth | `admin_users` (email, name, role `owner|designer`, password_hash, totp_secret_enc, totp_enabled, status, failed_attempts, last_login_at) · `admin_sessions` (id_hash, user_id, mfa_verified, ip, ua, created_at, last_seen_at, expires_at, revoked_at) · `admin_recovery_codes` · `admin_tokens` (invite/reset, token_hash, purpose, expires_at, used_at) |
| Catalogue | `categories` (slug, name, type `occasion|collection`, description, seo_title, seo_description, intro, outro, image_key, visible, featured, sort) · `products` (slug, name, kind `personalised|wall_art`, description, included jsonb, photo_slots, text_fields text[], discount_pct, is_new, status `active|draft|archived`, seo_*) · `product_categories` · `product_images` (key, alt, sort) · `frame_sizes` · `frame_colours` · `product_sizes` (product_id, size_id, price_cents) · `product_colours` · `add_ons` · `slug_redirects` |
| Customers | `customers` (email, name, password_hash, email_verified_at, status, terms/privacy versions, marketing consent) · `customer_addresses` (district enum, one default) · `customer_sessions` · `email_otps` (HMAC code, purpose, attempts) |
| Checkout / orders | `orders` (number, customer_id, terms_version/terms_accepted_at/terms_text, public_token_hash, idempotency_key, payment_method, payment_status, stage, totals…, customer_*, shipping_*, occasion, needed_by, gift_message, proof_channel, expires_at, cod_confirmed_at) · `order_items` (product snapshot, size/colour snapshot, unit_price_cents, qty, personalisation jsonb, instructions) · `order_item_photos` (upload_id, slot) · `order_add_ons` (snapshot name + price) · `order_events` (timeline) |
| Media | `uploads` (key, purpose `photo|slip|proof|product_image`, status `pending|verified|rejected|deleted`, mime, bytes, width, height, sha256, original_name, owner_ref, expires_at, delete_after) |
| Payments | `payment_attempts` · `payment_events` · `refunds` · `bank_verifications` |
| Proofs | `proofs` (order_id, version, upload_id, token_hash, sent_via, sent_at, decision `pending|approved|changes_requested`, decided_at, customer_note, decided_ip) |
| Fulfilment | `shipments` (order_id, courier, tracking, shipped_at) · `production_checks` (order_id, step, done_by, done_at) |
| Consents | `consents` (customer_id, order_id, purpose `marketing_email|gallery|gallery_children`, version, granted_at, withdrawn_at) |
| System | `audit_log` (+ user_agent) · `outbox` (type, payload jsonb, status, attempts, next_attempt_at) · `rate_limits` (key, window_start, count) · `settings` (key, value jsonb) · `job_runs` (job, started_at, finished_at, status, stats) · `csp_reports` |

### 5.1 State machines

- **Payment status:** `pending → paid → (partially_refunded → refunded)`, `pending → failed|cancelled|expired → pending` (retry), `paid → charged_back`.
- **Stage:**
  `awaiting_payment → new → designing → proof_sent → (designing ↺ on changes) → production → shipped`
  Any stage before `shipped` can go to `cancelled` (owner only).
- Transitions are allowed **only** through `orders/state-machine.ts` (an explicit allowed-transitions table) and applied with conditional `UPDATE … WHERE stage = $from`.

---

## 6. Key flows

1. **Checkout:**
   1. UI requests signed upload URLs, and the browser PUTs the photos to R2.
   2. `uploads/complete` verifies and re-encodes them.
   3. `createOrder` (server action) validates, recalculates prices, checks the uploads, and inserts the order, items, photos and add-ons in one transaction (with idempotency).
   4. Card orders return PayHere form fields. COD and bank orders return the confirmation.
2. **Payment:**
   1. PayHere POSTs to `/api/payhere/notify`.
   2. The handler verifies the signature and amount, then records the event.
   3. A conditional update sets the order `paid` and moves the stage to `new`.
   4. A confirmation email is queued in the outbox.
3. **Proof:**
   1. The designer uploads a proof, which creates a `proofs` row with a token, and the order moves to `proof_sent`.
   2. The customer receives the link and approves or requests changes.
   3. The order moves to `production` (approved) or back to `designing` (changes).
4. **Ship:**
   1. The production checklist must be complete.
   2. Shipping records the shipment, moves the order to `shipped`, and sends the customer a tracking message.
5. **Jobs:**
   - every 15 min: outbox delivery
   - hourly: order expiry
   - nightly: reconciliation, retention, proof reminders
   - weekly: settlement check

---

## 7. Cross-cutting conventions

- **Errors** (`server/lib/errors.ts`):
  - `AppError` with `code` and `status`
  - subclasses: `ValidationError(400)`, `UnauthorizedError(401)`, `ForbiddenError(403)`, `NotFoundError(404)`, `ConflictError(409)`, `GoneError(410)`, `RateLimitedError(429)`, `PaymentError(402)`, `InternalError(500)`
  - `toHttp(e, requestId)` maps errors to JSON `{ error: { code, message, requestId } }`, with no internals exposed.
- **Server action result:** `{ ok: true, data } | { ok: false, error: { code, message, fieldErrors? } }`. Actions never throw to the client.
- **Money:** `cents` everywhere. Helpers `formatLkr(cents)` and `toPayHereAmount(cents)`. No floats.
- **Time:** stored in UTC. Business dates (needed-by) are `date` columns in `Asia/Colombo`. All "now" comes from `ctx.clock`.
- **Tokens:** `random.token(32)` gives base64url. Only `sha256(token)` is stored. Compare in constant time.
- **Order numbers:** Postgres sequence → `SL` + number (starting at 2052).
- **Pagination:** cursor-based (`createdAt,id`) for admin lists, with a page size of 20 by default and 100 at most.
- **Logging:** `ctx.log.info(event, fields)`, redacting through the deny-list in the security guide §14.1.
- **Feature flags:** `settings` table (`turnstile_enabled`, `cod_enabled`, `bank_transfer_enabled`, `express_design_enabled`).

---

## 8. Testing strategy

| Level | Tool | What | Where |
|---|---|---|---|
| Unit | Vitest | Pure functions: pricing, state machine, money, tokens, signature helpers, validators | `server/**/__tests__/*.unit.test.ts` |
| Integration | Vitest + **PGlite** with real migrations + adapter fakes | Service methods against a real Postgres engine: transactions, constraints, authorization, audit/outbox writes | `server/**/__tests__/*.int.test.ts` |
| Route | Vitest calling route handlers with `Request` objects | Status codes, origin checks, headers, rate limits | `app/**/__tests__/*.route.test.ts` |
| End-to-end | Playwright against `next dev` with seed data and fake PayHere | Full customer and admin journeys | `tests/e2e/*.spec.ts` |

- **Test database:** each test file gets a fresh PGlite instance with migrations applied (`createTestDb()`). Tests within a file reset tables with `TRUNCATE … CASCADE` in `beforeEach`.
- **Factories:** `tests/setup/factories.ts` (`makeProduct`, `makeOrder({ stage, paymentStatus })`, `makeAdmin({ role })`, …) insert through repos with sensible defaults.
- **Fakes:** in-memory storage, image, email, PayHere and clock. Fakes record calls so tests can assert on them (`email.sent`, `storage.objects`).
- **Coverage gates** (enforced in `vitest.config.ts`):

| Code | Lines | Branches |
|---|---|---|
| `server/modules/**` | ≥ 85% | ≥ 80% |
| `pricing`, `payments`, `orders/state-machine`, `auth` | ≥ 95% | — |

- **Every module prompt lists its mandatory test cases.** Those are the minimum, not the whole list.
- **Scripts:** `test` (all Vitest), `test:unit`, `test:int`, `test:e2e`, `check` (typecheck + lint + test + coverage).

---

## 9. Environments and config

| | Local dev | Staging | Production |
|---|---|---|---|
| Runtime | `next dev` (Node) with the Cloudflare dev platform proxy | Workers (preview) | Workers |
| DB | Neon `dev` branch or local Postgres | Neon `staging` branch | Neon `main` |
| Storage | R2 dev bucket or memory adapter | R2 staging bucket | R2 prod bucket |
| PayHere | Fake adapter or sandbox | Sandbox | Live |
| Email | Memory adapter (logged) | Resend (test domain) | Resend |

Config lives in `server/config/env.ts`, validated with Zod at startup. Secrets are stored with `wrangler secret put`, never in `wrangler.jsonc`.

---

## 10. Module boundaries and dependencies

```
auth ─────────────┐
catalog ──► pricing ──► checkout ──► payments ──► orders ──► proofs
uploads ──────────────────┘                          │          │
notifications ◄── (outbox from checkout/payments/orders/proofs) ┘
jobs ──► payments, orders, uploads, proofs, notifications
dashboard ──► orders, payments (read-only)
seo ──► catalog (read-only)
settings ──► used by checkout, notifications, jobs
```

A module may call another module's **service**. It may never call another module's **repo**, or query another module's tables directly. One exception: the `dashboard` reads through a dedicated read-only query file.
