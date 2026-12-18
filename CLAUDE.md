@AGENTS.md

# Secret Life: Project Instructions for Claude Code

Secret Life is a Sri Lankan e-commerce site for **personalised photo frames** (customers upload photos, we design, they approve a proof, we print, frame and ship) and **ready-made wall art**. **Customer accounts are required to check out**: email + password + name + address, with the email verified by a 6-digit OTP, and the phone collected per order. There's no guest checkout. PayHere/COD/bank-transfer payments, and a staff admin panel.

## Stack (don't change without an ADR)
Next.js 15 App Router on **Cloudflare Workers** (OpenNext) · TypeScript strict · **Drizzle ORM** + PostgreSQL (Neon; PGlite in tests) · Cloudflare R2 · Zod · Vitest + Playwright · Tailwind.

## Source of truth (read the relevant one before working in that area)
- `docs/00_BACKEND_ARCHITECTURE.md`: layers, folders, data model, flows
- `docs/APP_SECURITY_GUIDELINES.md`: security rules (SEC-x, API-x)
- `docs/PAYHERE_SECURE_CHECKOUT.md`: **anything touching payments or orders' payment state**
- `docs/SEO_GUIDELINES.md`: metadata, JSON-LD, sitemap, storefront pages
- `docs/progress/NN.md`: what earlier sessions built. **Read the latest before starting.**
- Detailed coding rules load automatically from `.claude/rules/` when you touch matching files.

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

## Design principles (summary; full rules are in `.claude/rules/solid-oop.md`)
- **SOLID + OOP in `server/`:**
  - Services, repositories and adapters are **classes** that depend on **interfaces** (ports), injected through the constructor.
  - Only the composition root (`server/container.ts`) and tests call `new` on concrete adapters or repositories.
- **Value objects** for domain primitives: `Money`, `PhoneNumber`, `Slug`, `OrderNumber`, `Token`. They're immutable and validated when created.
- **Strategy/registry instead of `switch` on types:** payment methods, notification messages, scheduled jobs and upload verifiers each get one class per variant (open/closed principle).
- **Composition over inheritance:** at most one level, used for error classes and abstract contract-test bases only.
- **React UI stays functional** (components + hooks). OOP applies to `server/` and domain code, not components.
- **Keep it simple:** don't add a pattern, abstraction or package until it removes real duplication or coupling. Rule of three.
- **Architecture override:** where `00_BACKEND_ARCHITECTURE.md` §3 says services "receive Ctx", read it as follows. Services receive only the ports they need through their constructor, plus a `RequestContext` (actor, requestId, ip). The composition root builds them per request from the platform bindings.
- **File-name mapping:** the module prompts use flat names. Implement them with the class layout from `solid-oop.md`, and keep the prompt's API names as the class's public methods:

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
- Add Koko or Mintpay, a "Best Sellers" section, social/Google login, guest checkout, or card fields on our pages.
- Mix customer and staff identities: separate tables, cookies, guards and login pages. A customer session must never reach `/admin`.

## Compliance (details in `.claude/rules/compliance-sri-lanka.md`)
- Sri Lanka **Personal Data Protection Act No. 9 of 2022** (as amended by Act No. 22 of 2025). Processing obligations apply from **1 January 2027**: minimise data, limit purposes, honour retention schedules, support customer data export and deletion, and handle breaches.
- **Electronic Transactions Act No. 19 of 2006** (as amended): keep a record of the terms version each customer accepted.
- **Consumer Affairs Authority Act No. 9 of 2003**: honest LKR prices, real "was" prices, clear delivery and refund terms.
- **PCI DSS:** card data only on PayHere's hosted page (stay within SAQ A scope).
- **OWASP ASVS L2 / Top 10**, **WCAG 2.2 AA**, **Google Search Essentials**.
- These rules aren't legal advice. Anything legally ambiguous becomes a `TODO(client)` for the owner and their lawyer.

## Definition of done
`npm run check` is green. The module's mandatory tests exist and pass. No new lint suppressions. Docs, ADRs and the progress report are updated. No secrets or personal data in the diff. The report lists any deviations and TODOs.
