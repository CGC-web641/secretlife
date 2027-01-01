# ADR 0005: npm overrides for dev-tooling audit advisories

**Status:** accepted · **Date:** 2026-12-10

## Context
`npm audit` reported 8 moderate advisories, with none high or critical. All came from build and dev tooling. `npm audit --omit=dev` already reported 0, so the deployed Worker wasn't affected. There were two root causes:

| Advisory | Reached through | Exposure |
|---|---|---|
| [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44): terser < 5.51.3 can leak input source-map contents | `@opennextjs/cloudflare` → `@opennextjs/aws` → `@node-minify/terser`, and `vite` | Build step only |
| [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99): esbuild ≤ 0.24.2 dev server answers cross-origin requests | `drizzle-kit` 0.31.11 (latest stable) → deprecated `@esbuild-kit/core-utils` → esbuild 0.18.20 | Only affects esbuild's `serve()` dev server, which drizzle-kit never starts |

`npm audit fix --force` would *downgrade* to `@opennextjs/cloudflare` 0.2.1 and `drizzle-kit` 0.18.1, breaking the build. The upstream drizzle-kit fix exists only in the 1.0 beta.

## Decision
Add `overrides` in `package.json`:
- `terser: ^5.51.3`, everywhere. This stays within the same major version.
- `esbuild: ^0.25.12`, **only** under `@esbuild-kit/core-utils`. This is the version drizzle-kit itself already uses directly.

Install scripts stay blocked (npm 11 `allowScripts`). The esbuild and workerd binaries resolve without them, and leaving them blocked is the safer supply-chain default.

**Verified after the change:**
- `npm audit`: 0 vulnerabilities
- `npm run db:generate`: loads the schema, no changes
- `npm run check`: green
- `next build`: passes
- OpenNext Worker build: passes
- local Workers preview: pages load with HTTP 200

## Consequences
- The overrides pin transitive versions, so they must be reviewed when the parent packages are upgraded:
  - **Remove the esbuild override** when drizzle-kit drops `@esbuild-kit` (drizzle-kit 1.0 stable).
  - **Remove the terser override** once `@opennextjs/aws` / `@node-minify/terser` and `vite` resolve terser ≥ 5.51.3 on their own.
- **`package-lock.json` is git-ignored** (`TODO(client)`), so CI resolves versions fresh. The overrides still apply, because they live in `package.json`.

## Update 2027-01-01: `ws`
The CI production audit (`npm audit --omit=dev --audit-level=high`) failed on four high-severity denial-of-service advisories in `ws` 8.0.0–8.23.3 ([GHSA-rx28-c24h-x234](https://github.com/advisories/GHSA-rx28-c24h-x234), [GHSA-w7p6-25gg-jppr](https://github.com/advisories/GHSA-w7p6-25gg-jppr), [GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w), [GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525)).

- **Reached through:** `@sentry/cloudflare` → `wrangler` → `miniflare`, the local Workers simulator. It counts as a production dependency only because `@sentry/cloudflare` is one. The newest `miniflare` still pins `ws` 8.23.1, and `npm audit fix --force` would downgrade `wrangler` to v3.
- **Decision:** override `ws: ^8.23.4`, the first patched version, within the same major version.
- **Remove it** once `miniflare` depends on `ws` ≥ 8.23.4 on its own.
