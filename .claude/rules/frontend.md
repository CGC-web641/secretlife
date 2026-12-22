---
paths:
  - "app/**/*.tsx"
  - "components/**/*.tsx"
---

# Frontend Rules
- **React stays functional:** components + hooks. Server Components by default. Add `"use client"` only for interactivity (configurator, uploads, cart, checkout steps, admin forms).
- **No business logic in components.** Prices come from the server (`getQuote` / `shared/pricing-display.ts` mirror), and permissions come from server-provided flags (`allowedNextStages`, `canDecide`).
- **Forms** use the shared Zod schemas (`shared/schemas/*`) for client validation and show server `fieldErrors`. Submit buttons disable on submit, and repeatable actions carry an idempotency key.
- **Never import `server/**`** in a client component. Data reaches the client through props or server actions only.
- **Keep the design system:** the storefront uses the tokens in `tailwind.config.ts` (ivory, paper, ink, stone, burgundy, brass, line), Cormorant Garamond headings (`h-display`) over Montserrat text, letter-spaced uppercase labels, thin borders and no rounded corners (ADR 0028). `blush`, `cream` and `sage` are for the admin panel; `sage` also marks success on the storefront.
- **Accessibility:** WCAG 2.2 AA (see the compliance rule).
- **SEO:** follow `docs/SEO_GUIDELINES.md`. One `<h1>` per page. Main content server-rendered. `next/image` with correct `sizes` and `priority` only on the LCP image.
- No Koko or Mintpay widgets. No "Best Sellers" section. The product page header stays visible from the top.
