@AGENTS.md

# Secret Life: Project Instructions for Claude Code

Secret Life is a Sri Lankan e-commerce site for **personalised photo frames** (customers upload photos, we design, they approve a proof, we print, frame and ship) and **ready-made wall art**. Guest checkout, PayHere/COD/bank-transfer payments, and a staff admin panel.

## Stack (don't change without an ADR)
Next.js 15 App Router on **Cloudflare Workers** (OpenNext) · TypeScript strict · **Drizzle ORM** + PostgreSQL (Neon; PGlite in tests) · Cloudflare R2 · Zod · Vitest + Playwright · Tailwind.

## Source of truth (read the relevant one before working in that area)
- `docs/00_BACKEND_ARCHITECTURE.md`: layers, folders, data model, flows
- `docs/APP_SECURITY_GUIDELINES.md`: security rules (SEC-x, API-x)
- `docs/PAYHERE_SECURE_CHECKOUT.md`: **anything touching payments or orders' payment state**
- `docs/SEO_GUIDELINES.md`: metadata, JSON-LD, sitemap, storefront pages
- `docs/progress/NN.md`: what earlier sessions built. **Read the latest before starting.**
- Detailed coding rules are in the **Detailed rules** sections at the end of this file. Each says which paths it applies to.

If two documents conflict: **this file → security guide → payment guide → architecture → SEO guide**. Report any conflict you find instead of picking one silently.

## Commands
```
npm run dev            # local dev (Node + Cloudflare dev proxy)
npm run check          # typecheck + lint + tests + coverage: must pass before you say "done"
npm run test:unit | test:int | test:route | test:ui
npm run test:e2e       # Playwright against `next start` (run `npm run build` first)
npm run db:generate    # create a migration from schema changes (never hand-edit merged migrations)
npm run preview        # OpenNext build + local Workers preview
```

## Design principles (summary; full rules are in **SOLID and OOP Rules** below)
- **SOLID + OOP in `server/`:**
  - Services, repositories and adapters are **classes** that depend on **interfaces** (ports), injected through the constructor.
  - Only the composition root (`server/container.ts`) and tests call `new` on concrete adapters or repositories.
- **Value objects** for domain primitives: `Money`, `PhoneNumber`, `Slug`, `OrderNumber`, `Token`. They're immutable and validated when created.
- **Strategy/registry instead of `switch` on types:** payment methods, notification messages, scheduled jobs and upload verifiers each get one class per variant (open/closed principle).
- **Composition over inheritance:** at most one level, used for error classes and abstract contract-test bases only.
- **React UI stays functional** (components + hooks). OOP applies to `server/` and domain code, not components.
- **Keep it simple:** don't add a pattern, abstraction or package until it removes real duplication or coupling. Rule of three.
- **Architecture override:** where `00_BACKEND_ARCHITECTURE.md` §3 says services "receive Ctx", read it as follows. Services receive only the ports they need through their constructor, plus a `RequestContext` (actor, requestId, ip). The composition root builds them per request from the platform bindings.
- **File-name mapping:** the module prompts use flat names. Implement them with the class layout from **SOLID and OOP Rules** below, and keep the prompt's API names as the class's public methods:

  | Prompt name | Class-based file(s) |
  |---|---|
  | `service.ts` | `<module>.service.ts` (one or more service classes) |
  | `repo.ts` | `ports.ts` (interfaces) + `infra/drizzle-<name>.repository.ts` |
  | `state-machine.ts` | `domain/` entity + `OrderStateMachine` |
  | `getRequestCtx()` / `buildCtx()` | `server/container.ts` → `createContainer(env, requestContext)` |

## Always
1. **Read before writing:** check the existing code, the relevant doc and `docs/progress/`. Follow the existing patterns.
2. **Test-first for business rules.** Every service method gets integration tests (PGlite + fakes), and pure logic gets unit tests. Use the mandatory cases from the module prompt as the minimum.
3. **The server decides:** prices, totals, permissions and state transitions are computed server-side. The client is never trusted.
4. **Validate at the edge** with strict Zod schemas (`.strict()`). **Authorize in the service** (`requireRole` / token check). Return DTOs, never ORM rows.
5. **Audit and outbox inside the transaction** for every state change. No emails or HTTP calls inside transactions.
6. **Money** is integer cents (LKR). **Time** comes from the injected `Clock`. **Randomness** comes from the injected `Random`.
7. **Small, reviewable changes:** one module per branch (`feat/<module>`), Conventional Commits (`feat(orders): …`), pull requests into `dev`.
8. **Keep `docs/progress/NN.md` updated** and finish with the report format the module prompt asks for.
9. **Record decisions:** any non-obvious choice gets an ADR in `docs/adr/NNNN-title.md` (context, decision, consequences).
10. **Unsure? Choose the safer option and say so.** Leave `TODO(client)` for business decisions and `TODO(payhere-docs)` for unverified PayHere details, and list them in the report.

## Never
- Read, print or commit secrets (`.env*`, `.dev.vars*`), or hard-code keys. Use `server/config/env.ts` only.
- Weaken a test, lint rule, type setting, CSP, rate limit or validation to make something pass.
- Use `any`, `@ts-ignore`, non-null `!`, `eval`, `dangerouslySetInnerHTML` (except through the JSON-LD helper), raw SQL string concatenation, or `NEXT_PUBLIC_` secrets.
- Import `server/**` into a `"use client"` file, or touch another module's repository or tables directly. Call its service.
- Mark an order paid anywhere except the payments module's verified notify and reconciliation path.
- Log or send personal data (email, phone, address, photos, tokens) to logs, analytics or error tracking.
- Push to `main` or `dev`, force-push, deploy, run migrations against a remote database, or add or upgrade a dependency **without asking first**.
- Add Koko or Mintpay, a "Best Sellers" section, customer accounts, or card fields on our pages.

## Compliance (details in **Legal and Standards Compliance** below)
- Sri Lanka **Personal Data Protection Act No. 9 of 2022** (as amended by Act No. 22 of 2025). Processing obligations apply from **1 January 2027**: minimise data, limit purposes, honour retention schedules, support customer data export and deletion, and handle breaches.
- **Electronic Transactions Act No. 19 of 2006** (as amended): keep a record of the terms version each customer accepted.
- **Consumer Affairs Authority Act No. 9 of 2003**: honest LKR prices, real "was" prices, clear delivery and refund terms.
- **PCI DSS:** card data only on PayHere's hosted page (stay within SAQ A scope).
- **OWASP ASVS L2 / Top 10**, **WCAG 2.2 AA**, **Google Search Essentials**.
- These rules aren't legal advice. Anything legally ambiguous becomes a `TODO(client)` for the owner and their lawyer.

## Definition of done
`npm run check` is green. The module's mandatory tests exist and pass. No new lint suppressions. Docs, ADRs and the progress report are updated. No secrets or personal data in the diff. The report lists any deviations and TODOs.

## Setup note: prompt 01
When prompt 01 (project scaffold) runs, also follow **SOLID and OOP Rules**: create `server/container.ts` as the composition root, a class-based adapter/repository/service layout, contract tests in `tests/contracts/`, and ESLint rules for `complexity` (10), `max-lines` (300), `max-lines-per-function` (40), `eslint-plugin-boundaries`, and `madge --circular` in CI.

This file guides Claude but isn't enforced. The `deny`/`ask` permission rules in `.claude/settings.json` are enforced.

---

# Detailed rules

## SOLID and OOP Rules (server and domain code)

*Applies to: `server/**/*.ts`, `shared/**/*.ts`, `worker/**/*.ts`*

The goal is code that is easy to change safely: a new payment method, notification channel or order stage should mean **adding a class**, not editing ten files.

### Building blocks

| Kind | Form | Lives in | Example |
|---|---|---|---|
| **Value object** | Immutable class, private constructor, static factory that validates, `equals()` | `server/domain/` (shared ones) or `server/modules/<m>/domain/` | `Money.ofCents(419000)`, `PhoneNumber.parse("0771234567")`, `Slug.from("classic-frame")`, `OrderNumber`, `Token` |
| **Entity / aggregate** | Class with identity and behaviour that protects its own rules. Build from a repository row via `fromRecord()`, and serialise with `toRecord()` | `server/modules/<m>/domain/` | `Order` (stage transitions, totals invariants), `Proof`, `AdminUser` |
| **Port (interface)** | TypeScript `interface` named for the role, **no `I` prefix** | `server/modules/<m>/ports.ts` or `server/adapters/<a>/types.ts` | `OrderRepository`, `StorageAdapter`, `EmailAdapter`, `Clock` |
| **Repository** | Class implementing a port. The only place that touches Drizzle tables. Maps rows ↔ entities | `server/modules/<m>/infra/drizzle-<name>.repository.ts` | `DrizzleOrderRepository implements OrderRepository` |
| **Service (use case)** | Class with constructor-injected ports and public async methods (one per use case). Orchestrates entities, repositories and side-effect ports. **No HTTP/framework imports** | `server/modules/<m>/<m>.service.ts` | `OrderWorkflowService.startDesign(rc, orderId)` |
| **Adapter** | Class implementing an external-system port, plus a **fake** class for tests | `server/adapters/<a>/` | `R2StorageAdapter`, `MemoryStorageAdapter` |
| **Strategy** | Interface plus one class per variant, chosen through a **registry** | inside the module | `PaymentMethodHandler` → `CardPayHereHandler`, `CashOnDeliveryHandler`, `BankTransferHandler` |
| **DTO / schema** | Plain types inferred from Zod schemas, with no behaviour | `server/modules/<m>/schemas.ts`, `shared/schemas/` | `CreateOrderInput`, `OrderCardDto` |
| **Composition root** | Function that builds the object graph per request, the **only** place that calls `new` on concrete classes (outside tests) | `server/container.ts` | `createContainer(env, requestContext)` |

### S: Single Responsibility
- A class has **one reason to change**. `OrderWorkflowService` (stages), `ShippingService` (shipments) and `OrderQueryService` (lists/search) are separate, not one `OrderService` god class.
- Controllers (route handlers, server actions) only parse → authorize → call **one** service method → map the result.
- Size limits (ESLint enforces them where it can; split when you exceed them):
  - file ≤ 300 lines
  - class ≤ 200 lines
  - function or method ≤ 40 lines
  - cyclomatic complexity ≤ 10
  - ≤ 4 positional parameters (use a single options object beyond that)
- No `utils.ts` dumping grounds. Name files after what they do (`money.ts`, `tokens.ts`).

### O: Open/Closed
- **Never add a `switch`/`if` chain on a type tag in more than one place.** Put the variants behind an interface and a registry:
  ```ts
  export interface PaymentMethodHandler {
    readonly method: PaymentMethod;
    start(tx: Tx, rc: RequestContext, order: Order): Promise<CheckoutNext>;
    initialStage(): OrderStage;
  }
  export class PaymentMethodRegistry {
    constructor(private readonly handlers: readonly PaymentMethodHandler[]) {}
    get(method: PaymentMethod): PaymentMethodHandler { /* throws ValidationError if unknown/disabled */ }
  }
  ```
- Apply the same pattern to:
  - **notifications:** `MessageDefinition` per message type; `Channel` per channel (email now, SMS later)
  - **jobs:** a `Job` interface + a `JobRegistry`
  - **upload verification:** a `FileVerifier` per purpose
  - **order stages:** a transition table inside `OrderStateMachine`, with no stage logic scattered elsewhere
- A single exhaustive `switch` inside a registry or factory is fine. Always end it with `assertNever(x)`.

### L: Liskov Substitution
- Every port has a **shared contract test suite** (`tests/contracts/<port>.contract.ts`). Both the real adapter and the fake must pass it. A fake that behaves differently from production is a bug.
- Subtypes must not strengthen preconditions or weaken guarantees. For example, every `StorageAdapter.delete` is idempotent, and every `Clock.now()` returns a UTC `Date`.
- Don't override a method to throw "not supported". If a variant can't do something, the interface is too wide (see I).

### I: Interface Segregation
- Ports are small and named for what the client needs. `ProofPreviewRenderer` (`watermark`) is separate from `ImageInspector` (`inspect`), even if one class implements both.
- A service takes only the ports it uses, never the whole container. **Never pass the container or `env` into services.**
- Repository interfaces expose use-case-shaped methods (`findForStaffView(id)`, `transitionStage(id, from, to)`), not a generic `query(sql)`.

### D: Dependency Inversion
- **Imports go one way:** `app/` → service (through the module's `index.ts`) → domain + ports. Adapters and repositories implement ports. The domain never imports Drizzle, R2, Next.js or `fetch`.
- `new` on a concrete adapter or repository appears **only** in `server/container.ts` and in tests. ESLint `no-restricted-syntax` / `eslint-plugin-boundaries` enforces it.
- Platform specifics (Workers bindings, `getCloudflareContext`, `process.env`) are read **only** in `server/config/env.ts` and `server/container.ts`.

### Transactions (Unit of Work)
```ts
export interface TransactionManager { run<T>(work: (tx: Tx) => Promise<T>): Promise<T>; }
// service
await this.tx.run(async (tx) => {
  const order = await this.orders.getForUpdate(tx, orderId);
  order.startDesign(rc.actor);                 // entity enforces the rule
  await this.orders.saveStage(tx, order);      // conditional UPDATE … WHERE stage = :from
  await this.audit.record(tx, rc, order.lastEvent());
  await this.outbox.enqueue(tx, …);
});
```
Repositories take `tx` as their first argument for writes. Never open a transaction inside a repository.

### Errors
- Use the error class hierarchy in `server/lib/errors.ts` (`ValidationError`, `ForbiddenError`, `ConflictError`, …). Domain methods throw domain errors. Controllers map them with `toHttp()` / `toActionResult()`.
- **Never** `throw "string"` or a plain `Error` for expected business outcomes. **Never** swallow errors. Log once, at the edge, with the `requestId`.

### Module boundaries
- Each module exposes **only** `server/modules/<m>/index.ts` (services, public types, factory for the container). Everything else is private. Other modules must not deep-import it.
- No circular dependencies between modules (`madge --circular` runs in CI). If two modules need each other, extract a port or pass data through the caller.

### Style
- Prefer `readonly` fields and `private` constructors with static factories for value objects. Entities expose behaviour, not setters.
- Prefer early returns and guard clauses. No nesting beyond 3 levels.
- TSDoc on every public service method: what it does, who may call it, errors it throws.
- Names: classes `PascalCase` nouns. Methods are verbs that state intent (`approveProof`, not `update`). Booleans read as questions (`isLatest`, `canDecide`).
- **DRY with judgement:** duplicate twice, abstract on the third occurrence.

## TypeScript Rules

*Applies to: `**/*.ts`, `**/*.tsx`*
- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` stay on. **No `any`**: use `unknown` and narrow with Zod or type guards. No `@ts-ignore`/`@ts-expect-error` without a linked issue and a reason.
- No non-null assertion `!`. Handle the `undefined` case or throw a typed error.
- Exhaustiveness: `switch` on a union ends with `default: return assertNever(x)`.
- Prefer `type` for unions and data shapes, `interface` for ports and class contracts. Prefer `readonly` arrays and properties for inputs and DTOs.
- Infer types from Zod schemas (`z.infer<typeof Schema>`). Don't write the same shape twice.
- Use **branded types** for IDs and money: `type OrderId = string & { readonly __brand: 'OrderId' }`, `type Cents = number & { readonly __brand: 'Cents' }`. Never pass a raw `string` where an `OrderId` is expected.
- `async` functions always return `Promise<T>` with an explicit return type on exported functions and public methods.
- No floating promises (`@typescript-eslint/no-floating-promises`). Fire-and-forget work goes through `waitUntil`.
- Dates: `Date` in UTC internally. Format with `Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo' })` at the edge only.
- Imports use the path aliases (`@/server/...`, `@/shared/...`). No deep relative chains (`../../../`).

## Testing Rules

*Applies to: `**/*.test.ts`, `**/*.test.tsx`, `tests/**`, `vitest.config.ts`, `playwright.config.ts`*
- **Write tests alongside code** (test-first for business rules). A change without tests isn't done.
- **Pyramid:**
  - **unit** (pure domain, value objects, strategies, state machine)
  - **integration** (services against **PGlite with real migrations** + fakes)
  - **route** (handlers via `Request`)
  - **end-to-end** (Playwright, critical journeys only)
- **Use fakes, not mocks**, for ports we own (`MemoryStorageAdapter`, `FakeClock`, `MemoryEmailAdapter`, `FakePayHereClient`). Use `vi.fn()` spies only to assert that a call happened at a boundary.
- **Never mock** the database, Drizzle or a module's own repository in integration tests. That hides real SQL and constraint bugs.
- **Contract tests:** every port has `tests/contracts/<port>.contract.ts`, run against both the fake and the real adapter (the real one in a CI job with credentials, or a local emulator).
- **Deterministic:** inject `FakeClock` and seeded `Random`. No `Date.now()`, `Math.random()`, real network or `setTimeout` waits in tests. Each test file gets a fresh database, and tables are truncated between tests.
- **Arrange–Act–Assert**, one behaviour per test. Names describe behaviour: `it('rejects a proof decision when the order is no longer in proof_sent')`.
- **Factories** (`tests/setup/factories.ts`) for data. No copy-pasted object literals over 5 fields.
- **Every bug fix starts with a failing regression test.**
- **Authorization:** every new service method gets anonymous / designer / owner cases (and customer-token cases where relevant), added to the shared authz matrix test.
- **Snapshots** only for email templates and serialised JSON-LD, and they're reviewed in the pull request. Never snapshot whole pages.
- **Coverage gates** are a floor, not a goal: `server/modules/**` ≥ 85% lines / 80% branches; pricing, payments, auth and the order state machine ≥ 95%.
- **Never** skip, `.only`, delete or loosen a failing test to get green. If a test is wrong, fix it and explain why in the commit.

## Security Rules (summary of `docs/APP_SECURITY_GUIDELINES.md`; read the full guide for details)

*Applies to: `app/api/**`, `app/**/actions.ts`, `server/**`, `middleware.ts`, `next.config.*`, `wrangler.jsonc`*
- **Every endpoint and server action** follows the API contract (API-1…API-12):
  - method allowlist
  - same-origin check on writes (except the PayHere notify and cron routes, which use signatures)
  - `requireRole()` or a token check **before any work**
  - strict Zod schema and body-size limit
  - shared rate limiter
  - DTO response with `Cache-Control: private, no-store` for personal data
  - generic errors with a `requestId`
- **Server actions are public endpoints.** Validate and authorize inside each one, even if the button is hidden in the UI.
- **Object-level access:** look records up through the actor. Never trust an id from the client without checking ownership. Guest access uses hashed 32-byte tokens with constant-time comparison. **Never** expose sequential order numbers as access keys.
- **Middleware redirects are not security** (CVE-2025-29927). Authorize in the service and page.
- **Uploads:** browser → signed R2 PUT only. Verify the magic bytes, re-encode to strip EXIF/GPS, keep the bucket private, use signed short-lived downloads. No SVG uploads.
- **Output:** React escaping only. JSON-LD goes through `jsonLd()`. Validate URLs before putting them in `href`/`src` (`https:` or relative only). CSV exports escape formula prefixes (`= + - @`).
- **Secrets** live only in `server/config/env.ts` (validated). Never log them. Never put a secret in a `NEXT_PUBLIC_` variable or a client bundle.
- **Logging:** use the redacting logger. Never log request bodies, cookies, `Authorization`, tokens, signatures, email, phone, address or signed URLs.
- **New dependency?** Ask first, and give the purpose, maintenance status and size impact on the Worker bundle.
- When you add a route or action, update `docs/routes.md` (CI checks it).

## Payment Rules (read `docs/PAYHERE_SECURE_CHECKOUT.md` in full before editing anything here)

*Applies to: `server/modules/payments/**`, `app/api/payhere/**`, `app/(checkout)/**`, `features/checkout/**`, `server/modules/checkout/**`*
- Card data **never** touches our pages (PayHere hosted checkout only, PCI SAQ A scope).
- The checkout **hash is generated on the server only**. The merchant secret and App credentials never reach the client.
- **Only** the verified notify path (merchant_id + constant-time `md5sig` + amount/currency match + event dedupe) or the reconciliation job (same function) may set `payment_status = paid` for card orders. **The return URL never changes state.**
- Amounts: integer cents internally. `toPayHereAmount()` (two decimals, no separators) only when building the form and verifying the notify.
- One `payhere_order_id` per attempt (`SL2052-1`, `-2`, …). Retries create new attempts and never re-price.
- State changes use conditional `UPDATE … WHERE status IN (...) RETURNING`. Zero rows means already handled: log and stop.
- Store notify payloads **redacted** (no card holder name or expiry; last 4 digits only).
- Any change in this area needs the payment guide §17 tests updated and passing. Unverified PayHere API details stay `TODO(payhere-docs)`.

## Database Rules

*Applies to: `server/db/**`, `server/modules/**/infra/**`, `drizzle.config.ts`*
- **Schema changes:** edit `server/db/schema/*.ts` → `npm run db:generate` → commit the SQL. **Never edit a migration that's already merged.** Write a new one.
- **Migrations must be backward compatible** with the running app version (expand → migrate data → contract over two releases). No `DROP COLUMN`/`RENAME` in the same release that stops using it.
- Enforce invariants **in the database** as well as in code: `NOT NULL`, `CHECK`, `UNIQUE`, foreign keys with deliberate `ON DELETE`, enums.
- **Money columns** are `integer` cents with `CHECK (>= 0)` or `(> 0)`. **Timestamps** are `timestamptz`. Business dates (`needed_by`) are `date`.
- Every query in a repository is **parameterised** through Drizzle builders or the `sql` tagged template. **No string concatenation.** Dynamic sort/filter columns come from an allowlisted enum.
- Every query used by a list or filter has a supporting index. Add it in the same migration and mention it in the pull request.
- Transactions live in services (`TransactionManager.run`), never in repositories. Use `SELECT … FOR UPDATE` / `SKIP LOCKED` where the design says so.
- The `audit_log` table is append-only (trigger). Don't add code paths that update or delete it.
- The seed script refuses to run in production. Never point tests or seeds at a remote database.
- **Asking first is required** before running `db:migrate`, `drizzle-kit push` or `drizzle-kit drop` against any non-local database.

## Frontend Rules

*Applies to: `app/**/*.tsx`, `features/**/*.{ts,tsx}`, `components/**/*.{ts,tsx}`, `lib/**/*.ts`*
- **Structure (ADR 0004):**
  - `app/` holds **routes only**: `page.tsx`, `layout.tsx`, metadata, `generateStaticParams`, JSON-LD and composition of features. No client state, hooks or business rules in `app/`.
  - `features/<feature>/` owns one area of behaviour (`cart`, `catalog`, `configurator`, `uploads`, `checkout`, `orders`, `catalog-admin`, `newsletter`): `components/`, data and hooks. Its **`index.ts` is the only public entry**. Other code imports `@/features/<feature>`, never a deep path. Inside a feature, use relative imports.
  - `components/ui/` holds feature-free primitives (`Logo`, `SectionHeading`, admin `Modal`/`PageHeader`, `useDismiss`). `components/layout/` holds the site chrome (`Header`, `Footer`, `AdminSidebar`, …) and may compose features.
  - `lib/` holds feature-free helpers (`format.ts`, `site.ts`). No `utils.ts`.
  - Imports point one way: `app → components/layout → features → components/ui → lib`. `eslint-plugin-boundaries` and `no-restricted-imports` enforce it, and `madge --circular` covers these folders.
- **React stays functional:** components + hooks. Server Components by default. Add `"use client"` only for interactivity (configurator, uploads, cart, checkout steps, admin forms).
- **No business logic in components.** Prices come from the server (`getQuote` / `shared/pricing-display.ts` mirror), and permissions come from server-provided flags (`allowedNextStages`, `canDecide`).
- **Forms** use the shared Zod schemas (`shared/schemas/*`) for client validation and show server `fieldErrors`. Submit buttons disable on submit, and repeatable actions carry an idempotency key.
- **Never import `server/**`** in a client component. Data reaches the client through props or server actions only.
- **Keep the design system:** the Yarn & Darn-style storefront (letter-spaced uppercase labels, thin borders, no rounded corners on the storefront), the Secret Life palette (ink, blush `#E8505B`, sage `#7FA86A`, cream) and the existing fonts.
- **Accessibility:** WCAG 2.2 AA (see the compliance rule).
- **SEO:** follow `docs/SEO_GUIDELINES.md`. One `<h1>` per page. Main content server-rendered. `next/image` with correct `sizes` and `priority` only on the LCP image.
- No Koko or Mintpay widgets. No "Best Sellers" section. The product page header stays visible from the top.

## Legal and Standards Compliance (Sri Lanka)

*Applies to: `server/modules/checkout/**`, `server/modules/orders/**`, `server/modules/uploads/**`, `server/modules/proofs/**`, `server/modules/notifications/**`, `server/modules/payments/**`, `server/modules/jobs/**`, `server/db/schema/**`, `app/(store)/**`, `app/(checkout)/**`, `app/order/**`, `app/proof/**`, `features/checkout/**`, `features/uploads/**`*

**These are engineering rules derived from the laws below. They are not legal advice.** When a rule is unclear for a specific case, add `TODO(client)` and list it in the progress report so the owner can confirm with a lawyer.

### 1. Personal Data Protection Act, No. 9 of 2022 (as amended by Act No. 22 of 2025)
The core processing obligations (Part I) and the controller/processor obligations (Part III) apply from **1 January 2027**. Build as if they apply at launch. Secret Life is the **controller**. Neon, Cloudflare, Resend, Sentry and PayHere are **processors** or independent controllers.

| Principle | What the code must do |
|---|---|
| Lawful basis and transparency | Order data is processed **to perform the contract**. Show a privacy notice link at checkout and at photo upload. Marketing emails need **separate, unticked, opt-in consent** stored with a timestamp and wording version (`consents` table: subject, purpose, version, granted_at, withdrawn_at). |
| Purpose limitation | Customer photos are used **only** to design and print that order. Using them in a gallery, social post or ad needs **explicit written consent** recorded per order (`gallery_consent` + timestamp). Without consent, never copy photos out of the private bucket. |
| Data minimisation | Collect only: name, phone, email, delivery address, occasion/needed-by date, personalisation text, photos. No date of birth, NIC numbers, gender, or extra optional fields "just in case". |
| Accuracy | Customers can correct contact or delivery details until the order is in production (an order-portal action, audited). |
| Storage limitation | Follow the retention schedule: photos and proofs **90 days after shipping**; bank slips **1 year**; order records **7 years** (`TODO(client)`: accountant to confirm), with addresses anonymised after 2 years; logs **30 days**; backups **≤ 30 days**. Retention must be **automatic** (the jobs module), not manual. |
| Integrity and confidentiality | Follow `APP_SECURITY_GUIDELINES.md` (private bucket, signed URLs, 2FA for staff, encryption in transit, audit log for photo downloads). |
| Data subject rights | Owner-only admin tools to **export** (JSON) and **erase/anonymise** one customer's data within 30 days of a verified request. Erasure keeps the accounting records (totals, payment ids) and anonymises the personal fields. Every request and its outcome are audited. |
| Breach handling | Security alerts go to the owner. The incident runbook includes notifying the Data Protection Authority and affected customers as the Act requires. Never delete evidence (the audit log is append-only). |
| Cross-border transfer | Data is processed outside Sri Lanka (Neon in Singapore, Cloudflare global, email provider). List the processors and regions in the privacy policy (`docs/privacy-processors.md`, kept current when you add a vendor). |
| Children | Photos often show children. Never use them in marketing, even with general consent, without **explicit parental consent** for that purpose. Never run face recognition or any automated profiling on uploads. |

### 2. Electronic Transactions Act, No. 19 of 2006 (as amended)
Electronic contracts and records are valid, so keep a **reliable record of what the customer agreed to**:
- Store `terms_version` and `terms_accepted_at` on every order, and the exact checkbox text shown (versioned in `shared/legal/terms-versions.ts`).
- Order confirmations (email + `/order/[token]`) show the order number, items, total, delivery terms and the refund policy summary.
- Proof approval records `decided_at`, the IP and the proof version (already in the design). That's the customer's approval to print.

### 3. Consumer Affairs Authority Act, No. 9 of 2003 (fair trading)
- **Prices are in LKR**, shown clearly before checkout, with delivery fees and add-ons visible before payment. No hidden charges added after the customer clicks Pay.
- **Strikethrough ("was") prices must be real.** A discount shows the actual previous selling price. Don't invent inflated "original" prices. `discount_pct` applies to the real current price.
- "**Free delivery**" must show its condition (over Rs X) wherever it's advertised.
- **Refund/exchange policy** is shown before payment and linked from the footer. Personalised items: no change-of-mind returns, but **damaged or defective items must be remedied**. Never write copy that removes that right.
- No fake urgency (fake countdowns, "only 1 left" when that's untrue) and no fake reviews.

### 4. Tax
- `TODO(client)`: is the business VAT-registered? If yes, prices must say "inclusive of VAT" and invoices must carry the VAT number. Model it as a setting (`vat_registered`, `vat_number`). The default is not registered, with prices shown as final.

### 5. Payments: PCI DSS v4.0
- Card data is entered **only on PayHere's hosted checkout**. This keeps the site in the lightest PCI scope (SAQ A). **Any change** that would put card fields, an iframe we control, or card-related scripts on our pages needs explicit owner approval and a security review. Treat it as a blocked change.
- Follow `PAYHERE_SECURE_CHECKOUT.md` in full.

### 6. Accessibility: WCAG 2.2 Level AA
- Every interactive element is keyboard-reachable with visible focus. Inputs have labels. Errors are announced (`aria-live`) and described in text, not only in colour.
- Colour contrast ≥ 4.5:1 for text (3:1 for large text and UI components). Check the brand pink on white for small text.
- Target size ≥ 24×24 CSS px. Don't disable zoom. Respect `prefers-reduced-motion`.
- Images have meaningful `alt` text, and decorative ones `alt=""`. Upload slots announce their state ("Photo 2 of 4 uploaded").
- The end-to-end suite runs axe on key pages: no serious or critical violations allowed.

### 7. Other standards this project follows
- **OWASP ASVS 4.0 Level 2** and the **OWASP Top 10 (2021)**: see the security guide.
- **Google Search Essentials** (no cloaking, no doorway pages, structured data must match visible content): see the SEO guide.
- **The Twelve-Factor App** for config (environment, not code) and dev/prod parity.
- **Conventional Commits 1.0** and **Semantic Versioning** for release tags.
