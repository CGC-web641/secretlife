# Security audit (prompt 15)

Every rule in `docs/APP_SECURITY_GUIDELINES.md` checked against the code on `feat/hardening`, 2026-12-17.

Legend: ✅ met, with where · ⚠️ met with an accepted risk (see the "Accepted risks" table) · ❌ open, with a fix plan · 🧑‍💼 needs the client or the hosting set-up, not code (listed in `docs/progress/15.md`)

The customer-accounts amendment (prompt 03B) replaces guest tokens. "Customer (token)" in the guide now means "a verified customer, using their own session".

## §2 Architecture boundaries

| Rule | Status | Where / notes |
|---|---|---|
| SEC-2.1 `server-only` in every server file | ✅ | `server/__tests__/server-only.unit.test.ts` fails the build if any `server/**` file lacks it. |
| SEC-2.2 Only the env module reads `process.env`; invalid config fails | ✅ | `server/config/env.ts` (Zod, `assertDeployable`). The proxy's `lib/` helpers read only the platform bindings. |
| SEC-2.3 Data access checks authorization itself, with an explicit actor | ✅ | Every service method takes a `RequestContext` and calls `requireRole` / `requireCustomer` first. `authz-matrix.int.test.ts` and the module authz suites cover it. Catalogue writes parse the input before the role check, with no database work in between (still "before any work"). |
| SEC-2.4 DTOs only | ✅ | `shared/schemas/*` DTO types. Repositories map rows; route tests assert response shapes. |
| SEC-2.5 No secrets or other customers' data in client props; taint as a safety net | ⚠️ R-4 | Props are DTOs. `experimental_taint*` is not used: it needs `experimental.taint` and React canary APIs. |
| SEC-2.6 No `NEXT_PUBLIC_` secrets | ✅ | None exist. The Turnstile site key is read on the server and passed as a prop (ADR 0023). |

## §3 Headers and CSP

| Rule | Status | Where / notes |
|---|---|---|
| §3.1 Global headers on every response | ✅ | `lib/security-headers.mjs` via `next.config.mjs`; `middleware.csp.route.test.ts`. |
| §3.2 Nonce CSP, per-route variants | ✅ / ⚠️ R-1 | `server/http/security-headers.ts`, `proxy.ts`, ADR 0022. Static catalogue pages use `'unsafe-inline'` (R-1). |
| SEC-3.1 Report-only first, switchable without a deploy | ✅ | `csp_enforce` setting, default off (`server/http/csp-mode.ts`, 60 s cache). 🧑‍💼 Turn it on after 7 days with no unexpected reports, **and not before the storefront navigation blocker in ADR 0022 is fixed** (uploads, card payments and Turnstile would break). |
| SEC-3.2 Third-party scripts with nonce and exact hosts; never `*`, `https:`, `'unsafe-eval'` | ✅ | Only Turnstile (exact origin, auth pages). `'unsafe-eval'` only when `APP_ENV=development`. |
| SEC-3.3 `/api/csp-report`: rate limit, 8 KB, no personal data, alert on new types | ✅ | `server/http/csp-report-route.ts` (edge `report` budget, 413/415), `CspReportService` (dedupe, query stripped, `alert.csp_new_directive`). |
| SEC-3.4 Static/ISR pages can't carry a nonce | ⚠️ R-1 | ADR 0022. |
| §3.3 CORS | ✅ | No CORS headers anywhere (same-origin only). R2 bucket CORS is a 🧑‍💼 hosting item. |

## §4 Authentication

| Rule | Status | Where / notes |
|---|---|---|
| Staff: password + TOTP, separate table, cookie and login page | ✅ | `server/modules/auth`, `admin-cookie.ts`; `admin-guard-scan.unit.test.ts`. |
| Customers: email + password + OTP-verified email | ✅ | `server/modules/customers`. |
| NIST 800-63B passwords (length, breached list, no composition rules) | ✅ | `identity-shared` (common-passwords list, Argon2id). |
| Sessions: hashed ids, rotation on login and on password/email change, idle and absolute expiry | ✅ | `sessions.int.test.ts` ("issue a new id on every login (no fixation)"), `account.int.test.ts`. |
| Customer abuse (prompt 15 amendment): credential stuffing (IP + email) | ✅ | `login.int.test.ts` (5 per email+IP per 15 min, 30 per IP per hour) plus the edge `auth` budget and Turnstile. |
| OTP brute force: 5 attempts, 60 s resend, hourly caps | ✅ | `verify.int.test.ts`, `customer-edges.int.test.ts`. |
| Enumeration: identical responses | ✅ | `login`, `register`, `reset-password` int tests. |
| Enumeration: timing within ±50 ms | ⚠️ R-6 | Login is equalised (`verifyDummy`). Forgot-password for a real account sends the email inline (a Resend call), so it is slower. Accepted by the owner on 2026-12-17: monitor after launch. The fix plan is kept under F-1. |
| `returnTo` open redirect | ✅ | `shared/return-to.ts`, `shared/__tests__/returnTo.unit.test.ts`. |
| Never log OTP codes | ✅ | `log-redaction.int.test.ts` runs a real sign-up and asserts the code is in no log line. |

## §5 Authorization

| Rule | Status | Where / notes |
|---|---|---|
| §5.1 Role matrix | ✅ | `server/__tests__/security/authz-matrix.int.test.ts`: 24 capabilities × 4 roles, from the real services. |
| SEC-5.1 Every admin action/route/page calls `requireRole` itself | ✅ | `admin-guard-scan.unit.test.ts`; the route inventory (`npm run routes:check`) fails CI on an unguarded route or action. |
| SEC-5.2 Object-level checks in the data layer | ✅ | `server/__tests__/security/idor.int.test.ts`: other customers' order numbers, sequential numbers, random numbers and proof tokens → 404 with no data and no change. |
| SEC-5.3 Deny by default | ✅ | Unknown actions/routes fail the inventory check; unknown paths get the strictest CSP. |
| SEC-5.4 Anonymous 401 / designer 403 tests | ✅ | Module authz suites and the matrix. |

## §6 Customer access

| Rule | Status | Where / notes |
|---|---|---|
| Customer data scoped by `customer_id` from the session | ✅ | `findByNumberForCustomer` and similar; IDOR suite. |
| Proof tokens: hashed 32 bytes, constant-time, and the owner's session | ✅ | `proof-decision.service.ts` (`byToken`); IDOR suite. |

## §7 API contract (API-1 … API-12)

| Rule | Status | Where / notes |
|---|---|---|
| API-1 Method allowlist | ✅ | Only used methods are exported; `csp-report` answers 405 explicitly. Inventory lists the methods. |
| API-2 Origin check on writes | ✅ | `runAction` (`assertSameOrigin`); routes that write check it; PayHere notify and cron use signatures / bearer. |
| API-3 Authorize first | ✅ | See SEC-2.3. |
| API-4 Strict Zod | ✅ | Inventory fails on a non-strict schema. |
| API-5 Body limits | ✅ | `ACTION_MAX_BYTES`, route-specific limits, `bodySizeLimit: "1mb"`; files go to R2 directly. |
| API-6 Rate limits | ✅ | Edge budgets on every route and action (ADR 0023), plus Postgres counters for exact security limits. Inventory enforces it. |
| API-7 DTOs | ✅ | See SEC-2.4. |
| API-8 Generic errors with `requestId` | ✅ | `toHttp` / `toActionResult`; 5xx bodies never include messages. |
| API-9 `private, no-store` for personal data | ✅ | `handleRoute` defaults; route tests assert it. |
| API-10 Idempotency keys | ✅ | `createOrder` (`createOrder.idempotency.int.test.ts`), proof decisions are state-checked. |
| API-11 Audit every admin mutation | ✅ | `audit.record` inside each transaction; module tests assert the actions. |
| API-12 No SSRF or open redirects | ✅ | No user-supplied URL is fetched; redirects through `safeReturnTo`. |
| §7.3 Server actions: `allowedOrigins`, `bodySizeLimit` | ✅ | `next.config.mjs`. |
| §7.4 Route inventory, CI-checked | ✅ | `server/tools/route-inventory.ts`, `docs/routes.md`, `security.yml`. |

## §8 Input and output

| Rule | Status | Where / notes |
|---|---|---|
| React escaping only; JSON-LD via `jsonLd()` | ✅ | `react/no-danger` is an ESLint error outside the JSON-LD helper. |
| `href`/`src` validated (`https:` or relative) | ✅ | No schema accepts a URL from users or staff: links are built from slugs, and images from storage keys through `StaticPublicAssetUrls` (an `https:` base checked in `env.ts`). `returnTo` goes through `shared/return-to.ts`. |
| CSV formula escaping | ✅ | `server/lib/csv.ts` (`csvCell`); `orders/__tests__/export.int.test.ts`, `audit-viewer.int.test.ts`. |

## §9 Uploads

| Rule | Status | Where / notes |
|---|---|---|
| Signed R2 PUT, magic bytes, re-encode (EXIF/GPS stripped), private bucket, no SVG | ✅ | `server/modules/uploads`, `exif.int.test.ts`. `dangerouslyAllowSVG` off. |

## §10 Rate limiting and bots

| Rule | Status | Where / notes |
|---|---|---|
| §10.1 Cloudflare edge settings | 🧑‍💼 | ADR 0023 "Part A" checklist. |
| §10.2 Workers rate-limit binding before the database | ✅ | `edgeGuard` in `handleRoute` / `runAction`. Namespace ids in `wrangler.jsonc` are placeholders to confirm. |
| §10.3 Turnstile on sign-up, login, OTP resend, password reset | ✅ | ADR 0023, `turnstile.route.test.ts`. |
| §10.4 Cached catalogue; bad slugs 404 without a query | ✅ | `catalog-pages.ts` (`isWellFormedSlug`). |
| §10.5 Cost alarms | 🧑‍💼 | Cloudflare and Neon billing alerts. |
| Never limit `/api/payhere/notify` or `/api/cron/*` | ✅ | `edge: "exempt"`; the inventory test fails if any other route is exempt. |

## §11 Data protection

| Rule | Status | Where / notes |
|---|---|---|
| Encryption at rest for TOTP secrets and PayHere App secret | ✅ | `AesGcmSecretBox`. |
| Minimisation, retention schedule | ✅ | `retention.job.ts` (photos, addresses after 2 years, system rows). |
| Customer export and erasure (owner and self-service), audited | ✅ | `server/__tests__/security/privacy.int.test.ts`: the export holds one customer only; erasure anonymises, keeps totals and payment ids, purges photos and is audited. |
| Designer sees personal data only in active stages | ✅ | ADR 0016. |
| Backups restore-tested | 🧑‍💼 | Neon point-in-time restore; test quarterly. |

## §12 Secrets

| Rule | Status | Where / notes |
|---|---|---|
| Secrets only in platform settings; `.env*` ignored | ✅ | `.gitignore`; `env.ts`. |
| gitleaks in CI | ✅ | `security.yml` (full history, `fetch-depth: 0`). Not run locally in this session (Docker was not running). |
| Separate secrets per environment | 🧑‍💼 | `wrangler.jsonc` env blocks; values set by the developer. |
| Rotation runbook | ✅ | `docs/runbooks/rotate-secrets.md` (new). |
| Least-privilege database and R2 keys | 🧑‍💼 | Set up in Neon and Cloudflare. |

## §13 Dependencies and supply chain

| Rule | Status | Where / notes |
|---|---|---|
| Commit the lockfile; install with `npm ci` | ⚠️ R-7 | `package-lock.json` stays in `.gitignore` (owner decision, 2026-12-17). CI uses `npm install --ignore-scripts`; Dependabot and the audit gate still run. |
| Dependabot; security updates within 7 days | ✅ | `.github/dependabot.yml` (npm and actions, weekly, into `dev`). |
| `npm audit --omit=dev --audit-level=high` blocks | ✅ | `security.yml`. 0 vulnerabilities today. |
| Next.js on the latest patch | ✅ | Checked at release (prompt 18). |
| Actions pinned to SHAs, minimal permissions | ✅ | `security.yml`, `codeql.yml`. |
| Review new packages | ✅ | `@sentry/cloudflare@11.21.0` approved by the user; pinned exact. |
| No public server source maps | ✅ | `productionBrowserSourceMaps` not set; OpenNext does not serve server maps. |
| `eslint-plugin-security` | ❌ F-3 | Not installed (a new dev dependency needs approval). `react/no-danger`, `no-restricted-imports` and the boundaries rules are in place. |

## §14 Logging and monitoring

| Rule | Status | Where / notes |
|---|---|---|
| Structured JSON with `requestId` | ✅ | `JsonLogger`. |
| Redaction list | ✅ | `server/lib/logger.ts`, extended in this pass with Sri Lankan phone numbers, Drizzle `params:` and Postgres "Failing row contains". `log-redaction.int.test.ts` runs the full flow. |
| Security events always logged | ✅ | Audit log for logins, 2FA, exports, downloads; security counters for rate-limit hits, failed bot checks, OTP sends, CSP reports. |
| Error tracking with PII scrubbing, bodies off | ✅ | `@sentry/cloudflare` (`worker/index.ts`), `dataCollection` all off, `sentry-scrub.ts` (`beforeSend` / `beforeBreadcrumb`), release = `SENTRY_RELEASE` (git SHA). No tracing, no replay. |
| Uptime checks; `/api/health` returns `{ok:true}` only | ✅ / 🧑‍💼 | `/api/health` and the new `/api/health/deep` (bearer `CRON_SECRET`, database + R2 sentinel, 503 without details). Configure the monitor. |
| Owner alerts | ✅ | Security alert job (`security.flood`, `security.otp_spike`, `alert.csp_new_directive`). |
| Incident runbook | ✅ | `docs/runbooks/incident.md` (new). |

## §15 Infrastructure and domain

All 🧑‍💼: canonical host redirect, DNSSEC, CAA, registrar lock + 2FA, SPF/DKIM/DMARC, mail subdomain. See `docs/progress/15.md`.

## §16 Next.js checklist

| Item | Status | Where / notes |
|---|---|---|
| `poweredByHeader: false`, `reactStrictMode: true` | ✅ | `next.config.mjs`. |
| `images.remotePatterns` exact hosts; `dangerouslyAllowSVG` off | ✅ | `remotePatterns: []` (catalogue images are served from the public bucket origin directly). |
| `serverActions.allowedOrigins`, `bodySizeLimit` | ✅ | `next.config.mjs`. |
| `server-only` everywhere; no server imports in client files | ✅ | Unit test + ESLint `no-restricted-imports`. |
| Personalised routes dynamic and `no-store`; no ISR for personal data | ✅ | Account, checkout, admin pages read cookies (dynamic); `ResultCache` only for public data and the role-keyed dashboard. |
| `revalidate*` only from authenticated admin actions | ✅ | `runAction` `invalidates` runs only after the handler's role check. |
| Custom `error.tsx` / `not-found.tsx` leak nothing | ⚠️ R-5 | `not-found.tsx` exists. Errors use Next's built-in production page, which shows a generic message and a digest only. |
| `x-middleware-subrequest` stripped; patched Next | ✅ | `proxy.ts`; `middleware.csp.route.test.ts`. |
| Draft and preview routes need an admin session | ✅ | No draft-mode routes exist. |
| **Production build passes** (found in this pass) | ✅ | `next build` failed on `dev` since PR #16: the store layout called `storeNav()`, exported from a `"use client"` file. Fixed by moving it to `components/layout/store-nav.ts`. `npm run check` does not run `next build`; prompt 16's CI must. |

## §17 CI pipeline

| Stage | Status |
|---|---|
| Lint, typecheck, unit + integration tests | ✅ `npm run check` |
| Secret scan, dependency audit, route inventory | ✅ `security.yml` |
| E2E, header/CSP check in Playwright, `next build` in CI | ❌ F-4, deferred to prompt 16 (stored as a TODO by the user) |
| DAST (ZAP baseline) | ❌ F-4, prompt 16 |

## Accepted risks

| Id | Risk | Why accepted | Revisit when |
|---|---|---|---|
| R-1 | `script-src 'unsafe-inline'` on static catalogue pages | Static/ISR pages can't carry a nonce, and Next can't hash its streamed inline scripts. These pages render no user HTML, and the only personal data they take is the footer's newsletter email (ADR 0030). Every page that does has a nonce CSP. (ADR 0022) | Next supports hashed inline scripts, or a catalogue page shows user content. |
| R-2 | Hourly Postgres caps kept beside the edge limits on auth, checkout and uploads | Removing them would weaken a rate limit. They cost one write per request on low-volume, security-sensitive paths. (ADR 0023) | Never; they are the exact counters the guide asks for. |
| R-3 | Edge limiter fails open if the binding is missing | A missing binding must not take the store down. Turnstile, the Postgres caps and Cloudflare's own WAF still apply. Logged as `edge_limit_unavailable`. | — |
| R-4 | No React taint APIs (SEC-2.5) | Experimental; props are DTOs by construction (SEC-2.4) and server modules can't be imported into client files. | Taint becomes stable in React. |
| R-5 | No custom `error.tsx` | Next's production error page shows only a generic message and a digest, no stack or message. | The design team adds a branded error page. |
| R-6 | Forgot-password answers more slowly for real accounts (account enumeration by timing) | Owner decision (2026-12-17). Turnstile, the edge `auth` budget (10/min) and the hourly per-IP cap make bulk probing impractical. | Customers report it, or the security tiles show reset floods. Fix plan F-1. |
| R-7 | Lockfile not committed; CI resolves dependencies fresh | Owner decision (2026-12-17). Exact pins for the risky packages, Dependabot and `npm audit` in CI. | Before the team grows, or at the next supply-chain review. Fix plan F-2. |

R-1 … R-5 need the owner's sign-off before go-live (prompt 18); R-6 and R-7 were decided by the owner on 2026-12-17.

## Open items (fix plans)

| Id | Gap | Fix plan |
|---|---|---|
| F-1 (deferred, R-6) | Forgot-password timing differs for real accounts (inline Resend call). Rate limits (edge 10/min, 5/hour per IP) and Turnstile make bulk probing impractical, but the ±50 ms target isn't met. | Create the OTP row for every email (unknown emails get one that can never be used), and send the email after the response through a `BackgroundWork` port (Workers `waitUntil`; inline fallback in tests). Add a timing test with a fake email adapter that has latency. Needs a decision because it changes the reset flow. |
| F-2 (deferred, R-7) | Lockfile not committed | Remove `package-lock.json` from `.gitignore`, commit it, switch CI to `npm ci`. Needs your OK (it changes how everyone installs). |
| F-3 | `eslint-plugin-security` not installed | Add it as a dev dependency (needs approval), enable the recommended rules, fix or justify any hits. |
| F-4 | No E2E/header checks, `next build` or DAST in CI | Prompt 16. |
