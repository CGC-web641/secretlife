# ADR 0002: Composition root and constructor injection instead of a `Ctx` object

**Status:** accepted · **Date:** 2026-12-09

## Context
`00_BACKEND_ARCHITECTURE.md` §3.1 passes one `Ctx` object (db, storage, email, clock, actor, ...) into every service. CLAUDE.md overrides this: services are classes that receive only the ports they use through their constructor, plus a small `RequestContext`.

## Decision
- **`RequestContext`** (`server/domain/request-context.ts`) carries `actor`, `requestId` and `ip`. It is passed to service methods.
- **`server/container.ts`** is the composition root. Nothing else (apart from tests and a module's `index.ts` factory) calls `new` on a concrete adapter or repository; ESLint enforces this.
  - `createContainer(env, rc)` builds the ports for one request.
  - `wireServices(ports)` builds the module services. Tests use the same function.
  - `createRequestContainer(request)` is what route handlers use.
- **Ports and services are lazy.** A request builds only what it touches. That matters because:
  - a Neon pool must not be shared across requests on Workers, so one opened per request has to be closed (`dispose()`);
  - a port whose production implementation doesn't exist yet (PayHere HTTP, WASM image processing) fails only when used, not on every request.
- Each module exposes only `server/modules/<name>/index.ts`, including a `create<Name>Module(deps)` factory.

| Architecture doc | Implemented as |
|---|---|
| `Ctx`, `buildCtx()`, `getRequestCtx()` | `Ports`, `RequestContext`, `createContainer()`, `createRequestContainer()` |
| `createTestCtx()` | `createTestContainer(db)` in `tests/setup/test-container.ts` |
| `service.ts` / `repo.ts` | `<module>.service.ts`, `ports.ts` + `infra/drizzle-*.ts` |
| `server/lib/tokens.ts`, `money.ts` | value objects `server/domain/token.ts`, `server/domain/money.ts` (display formatting in `shared/format.ts`) |
| `server/lib/audit.ts`, `outbox.ts` | `server/lib/audit/` and `server/lib/outbox/` (port + Drizzle repository each) |

## Consequences
- Services can't reach ports they don't declare, which keeps dependencies visible and testable.
- Adding a module means three things: a factory in its `index.ts`, one lazy line in `wireServices`, and one field on `Services`.
- Route handlers go through `handleRoute()` (`server/http/handle-route.ts`). It maps errors, logs each failure once (by route name, never the URL path, which can hold tokens), adds `X-Request-Id`, and disposes the container.
