---
paths:
  - "app/**/*.tsx"
  - "features/**/*.{ts,tsx}"
  - "components/**/*.{ts,tsx}"
  - "lib/**/*.ts"
---

# Frontend Rules
- **Structure (ADR 0004):**
  - `app/` holds **routes only**: `page.tsx`, `layout.tsx`, metadata, `generateStaticParams`, JSON-LD and composition of features. No client state, hooks or business rules in `app/`.
  - `features/<feature>/` owns one area of behaviour (`cart`, `catalog`, `configurator`, `uploads`, `checkout`, `orders`, `catalog-admin`, `newsletter`): `components/`, data and hooks. Its **`index.ts` is the only public entry**. Other code imports `@/features/<feature>`, never a deep path. Inside a feature, use relative imports.
  - `components/ui/` holds feature-free primitives (`Logo`, `SectionHeading`, `JsonLd`, admin `Modal`/`PageHeader`, `useDismiss`). `components/layout/` holds the site chrome (`Header`, `Footer`, `AdminSidebar`, …) and may compose features.
  - `lib/` holds feature-free helpers (`format.ts`, `site.ts`, `json-ld.ts`). No `utils.ts`.
  - `shared/` is client-safe code the server also uses (formatting, form schemas). The old `shared/mock-data/` is gone (prompt 13); demo records live only in the dev seed (`server/db/seed/data/`). Every layer may import it; it imports nothing outside `shared/`.
  - Imports point one way: `app → components/layout → features → components/ui → lib`. `eslint-plugin-boundaries` and `no-restricted-imports` enforce it, and `madge --circular` covers these folders.
- **JSON-LD** renders only through `<JsonLd>` (`components/ui/JsonLd.tsx`). `react/no-danger` blocks `dangerouslySetInnerHTML` everywhere else.
- **React stays functional:** components + hooks. Server Components by default. Add `"use client"` only for interactivity (configurator, uploads, cart, checkout steps, admin forms).
- **No business logic in components.** Prices come from the server (`getQuote` / `shared/pricing-display.ts` mirror), and permissions come from server-provided flags (`allowedNextStages`, `canDecide`).
- **Forms** use the shared Zod schemas (`shared/schemas/*`) for client validation and show server `fieldErrors`. Submit buttons disable on submit, and repeatable actions carry an idempotency key.
- **Never import `server/**`** in a client component. Data reaches the client through props or server actions only.
- **Keep the design system:** the Yarn & Darn-style storefront (letter-spaced uppercase labels, thin borders, no rounded corners on the storefront), the Secret Life palette (ink, blush `#E8505B`, sage `#7FA86A`, cream). Typography is **Montserrat** (self-hosted in `app/fonts`, `font-sans`), except the home hero heading, which keeps Cormorant italic (`font-serif`, used nowhere else); the logo is the `SecretLife` wordmark ("Secret" regular, "Life" bold) from `components/ui/Logo.tsx`.
- **Accessibility:** WCAG 2.2 AA (see the compliance rule).
- **SEO:** follow `docs/SEO_GUIDELINES.md`. One `<h1>` per page. Main content server-rendered. `next/image` with correct `sizes` and `priority` only on the LCP image.
- No Koko or Mintpay widgets. No "Best Sellers" section. The product page header stays visible from the top.
