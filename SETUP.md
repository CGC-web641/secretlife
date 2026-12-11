# How to install these files in the repo

Copy everything into the **root of the repository**:

```
secretlife/
├─ CLAUDE.md                         ← loaded by Claude Code at the start of every session
└─ .claude/
   ├─ settings.json                  ← permission rules (commit this)
   └─ rules/
      ├─ solid-oop.md                ← loads when editing server/, shared/, worker/
      ├─ typescript.md               ← loads for any .ts/.tsx
      ├─ testing.md                  ← loads for tests and test config
      ├─ security.md                 ← loads for API routes, actions, server/, middleware
      ├─ payments.md                 ← loads for payments/checkout code
      ├─ database.md                 ← loads for schema, migrations, repositories
      ├─ frontend.md                 ← loads for app/components .tsx
      └─ compliance-sri-lanka.md     ← loads for checkout, orders, uploads, proofs, notifications, store pages
```

Then:
1. `git add CLAUDE.md .claude && git commit -m "chore: add Claude Code project instructions"`.
2. Start Claude Code in the repo root and run `/status`. "Setting sources" should list project settings. Then run `/memory` to confirm CLAUDE.md is loaded.
3. The first time, Claude Code asks you to **trust the folder**. `allow` rules only take effect after you trust it, while `deny`/`ask` rules apply immediately.
4. Personal overrides go in `.claude/settings.local.json` (git-ignored automatically when Claude Code creates it).
5. **Prompt 01 adjustment:** when you paste prompt 01, add: *"Follow CLAUDE.md and .claude/rules/solid-oop.md: create `server/container.ts` as the composition root, a class-based adapter/repository/service layout, contract tests in `tests/contracts/`, and ESLint rules for `complexity` (10), `max-lines` (300), `max-lines-per-function` (40), `eslint-plugin-boundaries`, and `madge --circular` in CI."*

Note: `CLAUDE.md` guides the agent but isn't enforced. The `deny`/`ask` rules in `settings.json` are enforced. For a hard guarantee on something else, add a PreToolUse hook.
