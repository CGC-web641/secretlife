# Local development with Neon

How a new developer connects their machine to the shared Neon project. Tests never use Neon:
`npm run check` runs against in-process PGlite.

## One-time set-up

1. Install the Neon CLI and sign in (opens a browser):
   ```
   npm i -g neon@latest
   neon login
   ```
2. Link this checkout to the project and check out **your own** dev branch. Never use `main`,
   which is reserved for production:
   ```
   neon link            # pick project "secretlife"
   neon checkout dev-<yourname> --create
   ```
   `neon checkout` writes `DATABASE_URL` (pooled host, used by the app), `DATABASE_URL_UNPOOLED`
   and `NEON_BRANCH*` into `.env`. `.env` and `.neon` are gitignored. Never commit them, and
   don't paste their values anywhere.
3. Add the remaining local settings to `.env` (names are in `.env.example`). Staff 2FA needs an
   encryption key. This command writes one without printing it:
   ```
   node -e "console.log('AUTH_ENCRYPTION_KEY='+require('crypto').randomBytes(32).toString('base64'))" >> .env
   ```
4. Check the connection, then apply migrations:
   ```
   npm run db:smoke     # select 1, Postgres version, applied and pending migrations
   npm run db:migrate
   ```
5. Create the first staff owner (only on an empty branch), then seed demo data:
   ```
   npm run admin:create-owner -- --email you@example.lk --name "Your Name"
   npm run db:seed
   ```
   The order matters: the seed adds its own owner, and `admin:create-owner` refuses once any
   owner exists.

## Where each runtime reads `.env`

| Command | How it gets `DATABASE_URL` |
|---|---|
| `npm run dev` | Next.js loads `.env`. The OpenNext dev proxy (wrangler) also reads `.env` because there is no `.dev.vars` |
| `npm run preview` | `wrangler dev` reads `.env` (no `.dev.vars`), and the OpenNext build bakes `.env` values into `.open-next/` |
| `db:smoke`, `db:seed`, `admin:create-owner` | `tsx --env-file-if-exists=.env`. A variable already set in the shell wins |
| `db:migrate` | drizzle-kit loads `.env` itself. A variable already set in the shell wins |

If you create a `.dev.vars` file, wrangler stops reading `.env`, so copy `DATABASE_URL` and
`AUTH_ENCRYPTION_KEY` into it yourself.

`npm run preview` serves on port 3000 (`wrangler.jsonc` → `dev.port`) so the browser origin
matches `APP_URL`. On any other port, server actions such as sign-in fail the same-origin check.

## Warnings

- **Don't deploy from a machine with a `.env`.** `opennextjs-cloudflare build` copies `.env*`
  values into the bundle (`.open-next/cloudflare/next-env.mjs`), so a deploy would ship your
  dev `DATABASE_URL`. Deploy from CI, with secrets set by `wrangler secret put`.
- `npm run db:migrate` and `npm run db:seed` change a remote database. Ask before running them
  (CLAUDE.md), and only against your dev branch. The seed refuses `APP_ENV=production`.
- Neon branches on the free plan suspend when idle. The first query after a pause takes a
  second or two.

## Useful commands

```
neon status                      # current project and branch
neon branches list               # all branches (check "expires")
neon checkout <branch>           # switch branch and rewrite .env
neon branches reset dev-<you> --parent   # start your branch over from main's data
```

Manual test steps are in [dev-testing-checklist.md](dev-testing-checklist.md).
