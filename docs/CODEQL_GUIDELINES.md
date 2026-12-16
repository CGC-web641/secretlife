# CodeQL Guidelines

How Secret Life uses GitHub CodeQL: what is scanned, when, what blocks a merge, and how every alert is handled. Read this before you dismiss an alert or change `.github/workflows/codeql.yml` or `.github/codeql/codeql-config.yml`. It sits alongside `APP_SECURITY_GUIDELINES.md`. If the two conflict, the security guide wins; report the conflict.

## 1. Principles
1. **Scan everything, hide nothing.** No paths and no query IDs are excluded. Noise is handled by a reviewed dismissal with a written reason, never by shrinking the scan.
2. **A finding is fixed in code by default.** A dismissal is the exception and must explain itself to someone reading it a year later.
3. **CodeQL supplements review, tests and ESLint; it doesn't replace them.** A clean scan doesn't mean the code is secure.

## 2. Setup
- **Advanced setup** (a workflow in the repo), not GitHub's default setup. Default setup can't be configured, run on demand or reviewed in a pull request. Default setup must stay **disabled** in Settings → Advanced Security → CodeQL analysis, or GitHub rejects the workflow's results.
- Files:
  - `.github/workflows/codeql.yml`: when it runs, the languages, the action versions.
  - `.github/codeql/codeql-config.yml`: the query suite (and nothing excluded).
- Changing either file needs a pull request reviewed by the owner. Never add `paths-ignore`, `paths` or `query-filters` without an ADR.

## 3. What is scanned
| Item | Setting | Why |
|---|---|---|
| Languages | `javascript-typescript` (all `.ts`, `.tsx`, `.js`, `.mjs`) and `actions` (the workflow files) | The whole app is TypeScript. The workflows can be attacked too (script injection, unsafe triggers). |
| Build mode | `none` | JavaScript/TypeScript needs no build. Every file in the checkout is analysed. |
| Query suite | `security-and-quality` | The widest standard suite: every security query in `security-extended`, plus code-quality queries (dead code, suspicious comparisons, unused values) that often hide bugs. |
| Paths | Everything in git: `app/`, `server/`, `shared/`, `lib/`, `features/`, `components/`, `tests/`, every `__tests__/`, config files and `.github/` | Test code and config can leak or misuse secrets too. Build output and dependencies aren't in git, so they're never scanned. |

## 4. When it runs
| Trigger | What | Use |
|---|---|---|
| Pull request into `dev` or `main` | Scans the merge result; alerts show on the PR's "Files changed" tab and in its checks | The merge gate (§5) |
| Push to `dev` or `main` | Scans the branch | Keeps each branch's alert list current |
| Every Monday 03:17 UTC | Scans the default branch | Picks up new CodeQL queries against unchanged code |
| **Manual: Actions → CodeQL → "Run workflow"** | Scans any branch you pick | **During manual testing**: run it on your feature branch before opening a PR, or after changing security-sensitive code (auth, payments, uploads, proofs, notifications) |

Results: Security tab → Code scanning, filtered by branch (`branch:feat/<name>`).

## 5. Merge gate
Set up once in Settings → Rules → Rulesets, for `dev` and `main`:
- **Require code scanning results:** tool **CodeQL**.
- **Security alerts threshold: All.** Any open security alert of any severity (critical, high, medium, low) blocks the merge.
- **Alerts threshold: Errors.** Quality findings at "error" level block; warnings and notes are fixed in the same PR or tracked (§6).
- Also require the PR's other checks (`npm run check`) and one owner approval.

A blocked PR is unblocked by fixing the code, or by a dismissal that follows §6. Never by turning the ruleset off.

## 6. Triage
### Timelines
| Severity | Action | By when |
|---|---|---|
| Critical / High | Fix in code, with a regression test | Before the PR merges. On `dev`/`main` (e.g. from a new query): within 2 working days, owner informed the same day |
| Medium | Fix in code | Before the PR merges; on `dev`/`main` within 2 weeks |
| Low / quality error | Fix in code | Before the PR merges |
| Quality warning / note | Fix if cheap; otherwise an issue labelled `codeql` | Next sprint |

### Dismissals
Only the **owner** dismisses an alert. Every dismissal has a comment, in this form:
`<why this is safe> · <evidence: file/ADR/test> · <who reviewed>`

| GitHub reason | Allowed when | Example comment |
|---|---|---|
| **Used in tests** | The flagged code is only in `tests/` or `__tests__/`, uses **fake** values, and never runs in production | "PayHere's required MD5 recomputed with node:crypto to check server/lib/md5.ts; fixture secret is fake (tests/setup/test-container.ts) · reviewed by owner" |
| **False positive** | The tool is wrong, e.g. a sanitiser it doesn't recognise. Name the sanitiser and the test proving it | "returnTo checked by isSafeReturnTo allowlist; shared/__tests__/returnTo.unit.test.ts · reviewed by owner" |
| **Won't fix** | Production code only, and only with an ADR explaining the accepted risk | "MD5 required by PayHere's signature scheme; ADR 0014 · reviewed by owner" |

Never dismiss:
- an alert about real customer data, tokens, passwords or keys reaching logs, URLs or the client;
- an injection alert (SQL, XSS, command, code, URL redirect, SSRF) without a test that proves the input is checked;
- an alert in `.github/workflows/` without the owner's sign-off.

A dismissed alert that comes back (code moved or changed) is triaged again. Earlier comments don't carry over automatically.

### Fixing
1. Read the alert's data-flow path ("Show paths") from source to sink.
2. Fix at the **edge** where possible (Zod schema, allowlist, the shared helper) rather than at one sink.
3. Add a failing test first (testing rules: every bug fix starts with a regression test).
4. Re-run CodeQL manually on the branch (§4) and confirm the alert is closed as fixed.
5. Copilot Autofix suggestions may be used as a starting point only; review them like any other code.

## 7. What CodeQL watches in this app
These query families matter most here. A hit on any of them is at least **high** priority, whatever severity GitHub shows.

| Area in this app | Rule we follow | CodeQL queries |
|---|---|---|
| Database (Drizzle, `sql` tag) | Parameterised queries only | `js/sql-injection` |
| Pages and emails | React escaping; JSON-LD only through `<JsonLd>` / `serializeJsonLd`; email templates escape every value | `js/xss`, `js/reflected-xss`, `js/stored-xss`, `js/html-constructed-from-input` |
| Login `returnTo`, PayHere return/cancel URLs | Allowlisted redirects only | `js/server-side-unvalidated-url-redirection`, `js/client-side-unvalidated-url-redirection` |
| Courier tracking links, outgoing HTTP (PayHere, Resend) | Fixed hosts, https only, templates validated | `js/request-forgery` |
| Logging | Redacting logger; no personal data or tokens | `js/clear-text-logging`, `js/log-injection` |
| Secrets and tokens | Only from `server/config/env.ts`; tokens hashed or encrypted at rest | `js/hardcoded-credentials`, `js/clear-text-storage-of-sensitive-data` |
| Passwords and hashing | Password hashing via the identity module; HMAC for OTPs | `js/insufficient-password-hash`, `js/weak-cryptographic-algorithm`, `js/biased-cryptographic-random`, `js/insecure-randomness` |
| Zod and regexes (phone, URLs, slugs) | Linear-time patterns | `js/redos`, `js/polynomial-redos` |
| JSON settings, payload merging | No user-controlled keys into objects | `js/prototype-polluting-assignment`, `js/prototype-pollution-utility` |
| Uploads and file names | Server-generated keys only | `js/path-injection`, `js/zipslip` |
| GitHub workflows | No untrusted `${{ }}` in `run:`; least-privilege `permissions` | `actions/code-injection/*`, `actions/untrusted-checkout/*`, `actions/missing-workflow-permissions` |

## 8. Known, accepted findings
Each is listed so reviewers don't "fix" required behaviour. Each also needs a dismissal per §6 when it appears.

| Finding | Where | Why it's accepted | Dismiss as |
|---|---|---|---|
| Weak crypto (MD5) over a secret | `server/modules/payments/__tests__/payhere.unit.test.ts`, `payments-harness.ts` | PayHere's checkout hash and notify signature **are** MD5. The tests recompute them with `node:crypto` as an independent check of `server/lib/md5.ts`. The secrets are fake. | Used in tests |
| Hard-coded secrets | `tests/setup/test-container.ts` (`TEST_PAYHERE_CONFIG`, `TEST_AUTH_SECRET`, `TEST_AUTH_ENCRYPTION_KEY`) | Fixed fake values so tests are deterministic. They must stay obviously fake and must never equal any real key. | Used in tests |

`server/lib/md5.ts` (production) is hand-written, so CodeQL may not recognise it as MD5. That doesn't make it safe as a general hash: it may be used **only** for PayHere's signature (ADR 0014). Any other use is a bug.

## 9. Writing code that scans clean
- Validate at the edge with strict Zod schemas. CodeQL follows data from `Request`, `FormData` and server-action arguments.
- Use the shared helpers (`<JsonLd>` / `serializeJsonLd`, `isSafeReturnTo`, the redacting logger, `checkedHref`) rather than one-off checks. One reviewed helper is one place for CodeQL and reviewers to trust.
- Never build SQL, HTML, URLs or shell strings by concatenating input.
- Test fixtures: obviously fake values (`test-…-not-real`), defined once in `tests/setup/`, never copied from a real `.env`.
- Workflows: pass untrusted values through `env:`, never inline `${{ github.event.* }}` in `run:`; set `permissions` per job.

## 10. Alongside CodeQL (repository settings)
Turn these on in Settings → Advanced Security. They catch what CodeQL doesn't:
- **Secret scanning and push protection:** blocks pushing a real key.
- **Dependabot alerts and security updates:** vulnerable packages. Upgrades still need the owner's OK (CLAUDE.md).
- **Dependency review** on PRs: flags a new vulnerable dependency before it merges.

## 11. Running CodeQL locally (optional)
The CodeQL CLI is a new tool and needs the owner's OK before anyone installs it. With it:
```
codeql database create .codeql-db --language=javascript-typescript --source-root .
codeql database analyze .codeql-db codeql/javascript-queries:codeql-suites/javascript-security-and-quality.qls --format=sarif-latest --output=codeql.sarif
```
Keep `.codeql-db/` and `*.sarif` out of git. The GitHub run (§4) is the record; a local run is only for faster feedback.

## 12. Maintenance
- Keep `github/codeql-action` on its current major version (now `v4`) and `actions/checkout` on `v5`. Dependabot for `github-actions` can raise these.
- Review this document and the alert list every quarter, and after any new module or third-party integration.
- After a CodeQL upgrade adds new alerts on `dev`, triage them within the §6 timelines; don't pause the scan.
