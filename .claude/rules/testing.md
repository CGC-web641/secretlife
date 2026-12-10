---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "tests/**"
  - "vitest.config.mts"
  - "playwright.config.ts"
---

# Testing Rules
- **Write tests alongside code** (test-first for business rules). A change without tests isn't done.
- **Pyramid:**
  - **unit** (pure domain, value objects, strategies, state machine)
  - **integration** (services against **PGlite with real migrations** + fakes)
  - **route** (handlers via `Request`)
  - **end-to-end** (Playwright, critical journeys only)
- **Use fakes, not mocks**, for ports we own (`MemoryStorageAdapter`, `FakeClock`, `MemoryEmailAdapter`, `FakePayHereClient`). Use `vi.fn()` spies only to assert that a call happened at a boundary.
- **Never mock** the database, Drizzle or a module's own repository in integration tests. That hides real SQL and constraint bugs.
- **Contract tests:** every port has `tests/contracts/<port>.contract.ts`, run against both the fake and the real adapter (the real one in a CI job with credentials, or a local emulator).
- **Deterministic:** inject `FakeClock` and seeded `Random`. No `Date.now()`, `Math.random()`, real network or `setTimeout` waits in tests. Each test file gets a fresh database, and tables are truncated between tests.
- **Arrange–Act–Assert**, one behaviour per test. Names describe behaviour: `it('rejects a proof decision when the order is no longer in proof_sent')`.
- **Factories** (`tests/setup/factories.ts`) for data. No copy-pasted object literals over 5 fields.
- **Every bug fix starts with a failing regression test.**
- **Authorization:** every new service method gets anonymous / designer / owner cases (and customer-token cases where relevant), added to the shared authz matrix test.
- **Snapshots** only for email templates and serialised JSON-LD, and they're reviewed in the pull request. Never snapshot whole pages.
- **Coverage gates** are a floor, not a goal: `server/modules/**` ≥ 85% lines / 80% branches; pricing, payments, auth and the order state machine ≥ 95%.
- **Never** skip, `.only`, delete or loosen a failing test to get green. If a test is wrong, fix it and explain why in the commit.
