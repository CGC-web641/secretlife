# Progress: Neon for local development

**Date:** 2026-12-10 · **Branch:** `chore/neon-dev-setup` · **Scope:** connect local dev to Neon,
check the connection and write the set-up steps. Tests still run on PGlite only.

## Done

| Step | Result |
|---|---|
| Neon CLI | `neon` 9.15.3 installed globally, signed in (profile `DEFAULT`) |
| Project | `secretlife` in `aws-ap-southeast-1`, linked through `.neon` (gitignored) |
| Branch | `dev` (`br-nameless-heart-biry2blt`, parent `main`, no expiry). `.env` points at it; `main` stays for production |
| Env names | `neon checkout` writes `DATABASE_URL` (pooled), which is the name `server/config/env.ts` reads. No `.dev.vars` needed: wrangler falls back to `.env` when `.dev.vars` is absent |
| Migrations | `npm run db:migrate` applied `0000`–`0003` to the `dev` branch (with approval) |
| Agent tooling | `neon init` installed the Claude Code plugin `neon-postgres@neon` 3.1.1 (user scope: Neon skills + the `plugin:neon:neon` MCP server). The MCP server still needs signing in through `/mcp`. Nothing else was installed |

## Code changes

- **`npm run db:smoke`** (`server/db/seed/smoke.ts`, `smoke-cli.ts`): connects with the app's
  Neon client, runs `select 1`, prints the Postgres version and the applied and pending
  migrations (matched to the journal tags). It never prints the connection string, host or
  user, and driver errors are reduced to a generic line. 4 PGlite tests in
  `server/db/__tests__/smoke.int.test.ts`.
- **`db:seed`, `admin:create-owner`, `db:smoke`** now run with `tsx --env-file-if-exists=.env`.
  Before this they only saw variables exported in the shell. Shell values still win, so CI is
  unaffected.
- **`wrangler.jsonc`:** `dev.port` is 3000, so `npm run preview` has the same origin as
  `APP_URL`. On 8787, every server action (sign-in included) failed `assertSameOrigin`.
- **`.gitignore`:** `.neon` (added by `neon init`).
- **Docs:** `docs/dev-setup-neon.md` (new developer steps) and `docs/dev-testing-checklist.md`
  (manual test list with commands).

## Decisions and findings

- **Migrations keep using `DATABASE_URL`.** Preferring `DATABASE_URL_UNPOOLED` in
  `drizzle.config.ts` was tried and reverted: drizzle-kit loads `.env` without overriding the
  shell, so `DATABASE_URL=<other db> npm run db:migrate` would quietly have migrated the `.env`
  branch instead. Drizzle runs Neon migrations in one transaction, which works through the pooler.
- **Deploy risk:** `opennextjs-cloudflare build` bakes `.env*` values into
  `.open-next/cloudflare/next-env.mjs`. Deploying from a developer machine would ship the dev
  `DATABASE_URL`. Deploys must come from CI with `wrangler secret put` secrets (documented).
- **Order of first-run commands:** `admin:create-owner` before `db:seed`, because the seed
  inserts its own owner and `bootstrapOwner` refuses once one exists.

## Not done yet

- Staff sign-in on `dev` and `preview`: waiting for the real staff email and name
  (checklist §2).
- Customer sign-in: prompt 03B isn't built yet (checklist §3).
- `AUTH_ENCRYPTION_KEY` in `.env`: the developer adds it with the command in the set-up doc.
- `npm run db:seed` on the `dev` branch: not run yet (needs approval, after create-owner).

## Checks

`npm run check` passes (see the commit).
