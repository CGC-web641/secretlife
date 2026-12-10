# Dev testing checklist

Manual checks to run against the **Neon `dev` branch** on a developer machine. Tick items as
you go, and note the date and the commit you tested. Set-up steps are in
[dev-setup-neon.md](dev-setup-neon.md).

Rules while testing:
- Use the Neon `dev` branch only. Run `neon status` first: it must say branch `dev`.
- Never paste connection strings, invite links, OTP codes or passwords into issues, chat or
  screenshots.
- Use the database queries below. They return yes/no answers and counts, not secrets.

---

## 0. Before every session

- [ ] Confirm you're on the dev branch: `neon status`
- [ ] Confirm the app can reach the database and all migrations are applied: `npm run db:smoke`
      (expect `select 1: ok` and an empty `Pending` line)
- [ ] Apply any new migrations (ask first, see CLAUDE.md): `npm run db:migrate`

## 1. Database setup (done 2026-12-10)

- [x] Neon project `secretlife` created in `aws-ap-southeast-1`
- [x] `dev` branch created (`br-nameless-heart-biry2blt`, no expiry)
- [x] `.env` has `DATABASE_URL` (pooled host). `.env`, `.dev.vars` and `.neon` are gitignored
- [x] `npm run db:migrate`: 4 of 4 migrations applied (`0000`–`0003`)
- [ ] `AUTH_ENCRYPTION_KEY` added to `.env` (staff 2FA needs it). This command writes it
      without printing it:
      `node -e "console.log('AUTH_ENCRYPTION_KEY='+require('crypto').randomBytes(32).toString('base64'))" >> .env`

## 2. Staff sign-in (prompt 03, merged)

**Blocked on:** the real staff email and the owner's official name.

Run these in this order. The dev seed creates its own owner (`owner@secretlife.test`), and
`admin:create-owner` refuses once any owner exists.

- [ ] Create the first owner (prints a one-time invite link, valid 48 h. Don't share it):
      `npm run admin:create-owner -- --email <staff email> --name "<official name>"`
- [ ] Seed the demo catalogue and data (dev only; refuses in production): `npm run db:seed`

### 2a. On `npm run dev` (Node runtime, http://localhost:3000)

- [ ] `npm run dev`
- [ ] Open the invite link: you see the "set a password" form
- [ ] Weak or common password (e.g. `password1234`) is refused
- [ ] Set a strong password (12+ characters)
- [ ] 2FA setup page shows a QR code. Scan it with an authenticator app and enter the code
- [ ] 10 recovery codes are shown once. Download or print them, and keep them off the repo
- [ ] You land on `/admin`
- [ ] Sign out, then sign in at `/admin/login` with email + password + current TOTP code
- [ ] Wrong password shows a generic error (doesn't say whether the email exists)
- [ ] Wrong TOTP code 5 times ends the half-signed-in session (back to `/admin/login`)
- [ ] One recovery code signs you in once; the same code is refused a second time
- [ ] Signed out, `/admin`, `/admin/orders` and `/admin/settings/users` redirect to `/admin/login`
- [ ] Settings → Security lists your session; "Sign out everywhere" ends it
- [ ] Forgot password (`/admin/forgot-password`): the response is the same for a known and an
      unknown email

### 2b. On `npm run preview` (Workers runtime, http://localhost:3000)

`preview` is pinned to port 3000 in `wrangler.jsonc` so the browser origin matches `APP_URL`.
Stop `npm run dev` first.

- [ ] `npm run preview` (builds with OpenNext, then runs `wrangler dev`)
- [ ] Sign in at `/admin/login` with password + TOTP, and reach `/admin`
- [ ] Sign out works, and `/admin` redirects to `/admin/login` afterwards

### 2c. Database checks (Neon console → SQL Editor → branch `dev`, or `npx drizzle-kit studio`)

These return counts and yes/no only. Don't run `select *` on these tables.

- [ ] A live staff session exists, and only a 64-character sha256 hash of its id is stored:
  ```sql
  select count(*) as live_sessions,
         bool_and(id_hash ~ '^[0-9a-f]{64}$') as only_hashes_stored,
         bool_and(mfa_verified) as all_mfa_verified
  from admin_sessions where revoked_at is null and expires_at > now();
  ```
- [ ] Passwords are argon2id hashes and TOTP secrets are encrypted, never plain:
  ```sql
  select count(*) as staff,
         bool_and(password_hash like '$argon2id$%') as passwords_are_argon2id,
         bool_and(totp_secret_enc like 'v1.%') as totp_secrets_encrypted
  from admin_users where status = 'active';
  ```
- [ ] The browser cookie `__Host-sl_session` value doesn't appear in the table
      (compare the cookie in DevTools → Application → Cookies with the `id_hash` values: they must differ)

## 3. Customer sign-in (prompt 03B, NOT BUILT YET)

**Blocked on:** prompt 03B (customer accounts), branch `feat/customer-accounts`. There's no
customer sign-in, registration, `/account` page or customer session code yet. Only the
`customers` and `customer_sessions` tables exist, and they're empty.

When 03B is merged, test:

- [ ] `npm run dev`, open `/register`, enter name, email, password and accept the terms
- [ ] The 6-digit OTP prints to the **server console** (dev email adapter, `APP_ENV=development` only)
- [ ] A unit test proves the OTP is never printed when `APP_ENV` is `production` or `staging`
- [ ] Wrong OTP 5 times is refused. The OTP expires after 10 minutes. Resend is rate limited
- [ ] Registering an existing email gives the same response as a new email
- [ ] Verify → sign in → land on `/account`
- [ ] A customer session can't reach `/admin` (redirects to `/admin/login`)
- [ ] Same flow on `npm run preview`
- [ ] Database check:
  ```sql
  select count(*) as live_sessions,
         bool_and(id_hash ~ '^[0-9a-f]{64}$') as only_hashes_stored
  from customer_sessions where revoked_at is null and expires_at > now();

  select count(*) as customers,
         bool_and(password_hash like '$argon2id$%') as passwords_are_argon2id,
         bool_and(email_verified_at is not null) as all_verified
  from customers where deleted_at is null;
  ```

## 4. Automated checks (any time)

- [ ] `npm run check`: typecheck, lint, circular imports, all tests and coverage (uses PGlite, never Neon)
- [ ] `npm run build && npm run test:e2e`: Playwright smoke tests

## Open items

| Item | Waiting on |
|---|---|
| Create the first owner | Staff email and official name |
| Customer sign-in tests | Prompt 03B |
| Invite and reset emails actually sent | Notifications module (for now, read the link from the create-owner output) |
| Neon MCP server (`plugin:neon:neon`) | Sign in with `/mcp` in an interactive Claude Code session (optional; the CLI covers setup) |
