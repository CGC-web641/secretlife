---
paths:
  - "server/db/**"
  - "server/modules/**/infra/**"
  - "drizzle.config.ts"
---

# Database Rules
- **Schema changes:** edit `server/db/schema/*.ts` → `npm run db:generate` → commit the SQL. **Never edit a migration that's already merged.** Write a new one.
- **Migrations must be backward compatible** with the running app version (expand → migrate data → contract over two releases). No `DROP COLUMN`/`RENAME` in the same release that stops using it.
- Enforce invariants **in the database** as well as in code: `NOT NULL`, `CHECK`, `UNIQUE`, foreign keys with deliberate `ON DELETE`, enums.
- **Money columns** are `integer` cents with `CHECK (>= 0)` or `(> 0)`. **Timestamps** are `timestamptz`. Business dates (`needed_by`) are `date`.
- Every query in a repository is **parameterised** through Drizzle builders or the `sql` tagged template. **No string concatenation.** Dynamic sort/filter columns come from an allowlisted enum.
- Every query used by a list or filter has a supporting index. Add it in the same migration and mention it in the pull request.
- Transactions live in services (`TransactionManager.run`), never in repositories. Use `SELECT … FOR UPDATE` / `SKIP LOCKED` where the design says so.
- The `audit_log` table is append-only (trigger). Don't add code paths that update or delete it.
- The seed script refuses to run in production. Never point tests or seeds at a remote database.
- **Asking first is required** before running `db:migrate`, `drizzle-kit push` or `drizzle-kit drop` against any non-local database.
