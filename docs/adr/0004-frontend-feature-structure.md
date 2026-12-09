# ADR 0004: Feature-based frontend structure

**Status:** accepted · **Date:** 2026-12-09

## Context
The UI came from a prototype with a flat layout:
- `components/store/*` and `components/admin/*` mixed site chrome, primitives and feature components (cart, configurator, uploads).
- Two large interactive screens lived inside `app/`: the 374-line checkout flow and the orders board. The admin catalogue screens were also client-component pages.
- A single `lib/data.ts` held every mock type, catalogue and order record, the price formatter, the site URL and the delivery constants.

As the backend modules land, each frontend area needs a clear owner and an import direction that tools can check. The restructure prompt that should have specified the target layout wasn't available, so this layout was designed from the task summary. This ADR records the choices.

## Decision
**Layers and import direction:** `app → components/layout → features → components/ui → lib`.

| Folder | Holds | May import |
|---|---|---|
| `app/` | Routes only: `page.tsx`, `layout.tsx`, metadata, `generateStaticParams`, JSON-LD, and composition of features | everything below |
| `components/layout/` | Site chrome: `AnnouncementBar`, `Header`, `Footer`, `WhatsAppButton`, `AdminSidebar` | features, ui, lib |
| `features/<name>/` | One area of behaviour: `components/`, data, hooks. **`index.ts` is the only public entry.** | other features (through `index.ts` only), ui, lib |
| `components/ui/` | Feature-free primitives: `Logo`, `SectionHeading`, admin `Modal`/`PageHeader`/`Toggle`/`Stat`, `useDismiss` | ui, lib |
| `lib/` | Feature-free helpers: `format.ts`, `site.ts` | lib |

**Features:**
- `cart`: provider, drawer, delivery constants
- `catalog`: mock catalogue data plus storefront product components
- `configurator`: product options and add to cart
- `uploads`: photo dropzone and the `UploadedPhoto` type
- `checkout`
- `orders`: mock orders plus the admin board
- `catalog-admin`: product, category and option managers
- `newsletter`

**Choices that weren't obvious:**
- **The configurator is its own feature.** It uses `cart`, and `cart`'s line type uses `catalog`'s `TextField`. Inside `catalog`, it would create a `catalog ⇄ cart` cycle.
- **`UploadedPhoto` moved from `CartProvider` to `features/uploads`,** so `uploads` depends on nothing and `cart` depends on `uploads`.
- **`components/layout` may import features.** The header shows the cart count. Passing the cart in as a prop from a server layout would change the component, and the brief was no behaviour change.
- **Server pages keep their markup in `app/`.** The home, product, collection, static-content and admin overview pages are server-rendered route compositions with metadata and JSON-LD; SEO wants that content server-rendered. Only client-state screens moved into features: checkout, the orders board and the catalogue managers. Their routes are now thin pages that render the feature component.
- **`lib/data.ts` was split by owner:**
  - `features/catalog/data.ts` (the file was moved with `git mv`, so history follows the largest part)
  - `features/orders/data.ts`
  - `features/cart/delivery.ts`
  - `lib/format.ts`
  - `lib/site.ts`
- **`formatRs` stays in `lib/format.ts`.** The mock data is in whole rupees, while `shared/format.ts#formatLkr` takes integer cents. Switching now would change behaviour. Swap it when features read server prices.
- **Path aliases:** `@/features/*` and `@/components/*` are declared explicitly in `tsconfig.json`. `@/*` already resolved them, and Vitest's `@/` alias covers both.
- **Tailwind's `content` now includes `features/**`.** Without it, classes used only in features would silently disappear from the CSS.

**Enforcement:**
- **`eslint-plugin-boundaries`:** UI elements `route`, `layout`, `feature`, `ui`, `ui-lib`, with `default: "disallow"`.
- **`no-restricted-imports`:**
  - `@/features/*/*` is forbidden, so other code must go through a feature's `index.ts`.
  - Deep relative imports are forbidden.
  - `@/server/**` is forbidden in `features/`, `components/` and `lib/`.
- **`madge --circular`** now also scans `app features components lib`.

## Consequences
- A new frontend area is a new `features/<name>/` with an `index.ts`. Lint shows any import that crosses layers the wrong way.
- Barrels re-export `"use client"` components next to plain data. Next keeps the client boundary per module, so this is safe. A barrel may pull a few extra modules into a client bundle until tree-shaking removes them.
- **History:** the moves landed as a pure-rename commit, followed by an import-update commit. `git log --follow` works on every moved file.
- **Mock data:** `features/catalog/data.ts` and `features/orders/data.ts` are mock data. They are replaced by service calls (through props or server actions) when the catalog and orders modules land. Until then, the admin screens use the same mock source as before.
