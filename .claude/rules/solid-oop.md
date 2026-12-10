---
paths:
  - "server/**/*.ts"
  - "shared/**/*.ts"
  - "worker/**/*.ts"
---

# SOLID and OOP Rules (server and domain code)

The goal is code that is easy to change safely: a new payment method, notification channel or order stage should mean **adding a class**, not editing ten files.

## Building blocks

| Kind | Form | Lives in | Example |
|---|---|---|---|
| **Value object** | Immutable class, private constructor, static factory that validates, `equals()` | `server/domain/` (shared ones) or `server/modules/<m>/domain/` | `Money.ofCents(419000)`, `PhoneNumber.parse("0771234567")`, `Slug.from("classic-frame")`, `OrderNumber`, `Token` |
| **Entity / aggregate** | Class with identity and behaviour that protects its own rules. Build from a repository row via `fromRecord()`, and serialise with `toRecord()` | `server/modules/<m>/domain/` | `Order` (stage transitions, totals invariants), `Proof`, `AdminUser` |
| **Port (interface)** | TypeScript `interface` named for the role, **no `I` prefix** | `server/modules/<m>/ports.ts` or `server/adapters/<a>/types.ts` | `OrderRepository`, `StorageAdapter`, `EmailAdapter`, `Clock` |
| **Repository** | Class implementing a port. The only place that touches Drizzle tables. Maps rows ↔ entities | `server/modules/<m>/infra/drizzle-<name>.repository.ts` | `DrizzleOrderRepository implements OrderRepository` |
| **Service (use case)** | Class with constructor-injected ports and public async methods (one per use case). Orchestrates entities, repositories and side-effect ports. **No HTTP/framework imports** | `server/modules/<m>/<m>.service.ts` | `OrderWorkflowService.startDesign(rc, orderId)` |
| **Adapter** | Class implementing an external-system port, plus a **fake** class for tests | `server/adapters/<a>/` | `R2StorageAdapter`, `MemoryStorageAdapter` |
| **Strategy** | Interface plus one class per variant, chosen through a **registry** | inside the module | `PaymentMethodHandler` → `CardPayHereHandler`, `CashOnDeliveryHandler`, `BankTransferHandler` |
| **DTO / schema** | Plain types inferred from Zod schemas, with no behaviour | `server/modules/<m>/schemas.ts`, `shared/schemas/` | `CreateOrderInput`, `OrderCardDto` |
| **Composition root** | Function that builds the object graph per request, the **only** place that calls `new` on concrete classes (outside tests) | `server/container.ts` | `createContainer(env, requestContext)` |

## S: Single Responsibility
- A class has **one reason to change**. `OrderWorkflowService` (stages), `ShippingService` (shipments) and `OrderQueryService` (lists/search) are separate, not one `OrderService` god class.
- Controllers (route handlers, server actions) only parse → authorize → call **one** service method → map the result.
- Size limits (ESLint enforces them where it can; split when you exceed them):
  - file ≤ 300 lines
  - class ≤ 200 lines
  - function or method ≤ 40 lines
  - cyclomatic complexity ≤ 10
  - ≤ 4 positional parameters (use a single options object beyond that)
- No `utils.ts` dumping grounds. Name files after what they do (`money.ts`, `tokens.ts`).

## O: Open/Closed
- **Never add a `switch`/`if` chain on a type tag in more than one place.** Put the variants behind an interface and a registry:
  ```ts
  export interface PaymentMethodHandler {
    readonly method: PaymentMethod;
    start(tx: Tx, rc: RequestContext, order: Order): Promise<CheckoutNext>;
    initialStage(): OrderStage;
  }
  export class PaymentMethodRegistry {
    constructor(private readonly handlers: readonly PaymentMethodHandler[]) {}
    get(method: PaymentMethod): PaymentMethodHandler { /* throws ValidationError if unknown/disabled */ }
  }
  ```
- Apply the same pattern to:
  - **notifications:** `MessageDefinition` per message type; `Channel` per channel (email now, SMS later)
  - **jobs:** a `Job` interface + a `JobRegistry`
  - **upload verification:** a `FileVerifier` per purpose
  - **order stages:** a transition table inside `OrderStateMachine`, with no stage logic scattered elsewhere
- A single exhaustive `switch` inside a registry or factory is fine. Always end it with `assertNever(x)`.

## L: Liskov Substitution
- Every port has a **shared contract test suite** (`tests/contracts/<port>.contract.ts`). Both the real adapter and the fake must pass it. A fake that behaves differently from production is a bug.
- Subtypes must not strengthen preconditions or weaken guarantees. For example, every `StorageAdapter.delete` is idempotent, and every `Clock.now()` returns a UTC `Date`.
- Don't override a method to throw "not supported". If a variant can't do something, the interface is too wide (see I).

## I: Interface Segregation
- Ports are small and named for what the client needs. `ProofPreviewRenderer` (`watermark`) is separate from `ImageInspector` (`inspect`), even if one class implements both.
- A service takes only the ports it uses, never the whole container. **Never pass the container or `env` into services.**
- Repository interfaces expose use-case-shaped methods (`findForStaffView(id)`, `transitionStage(id, from, to)`), not a generic `query(sql)`.

## D: Dependency Inversion
- **Imports go one way:** `app/` → service (through the module's `index.ts`) → domain + ports. Adapters and repositories implement ports. The domain never imports Drizzle, R2, Next.js or `fetch`.
- `new` on a concrete adapter or repository appears **only** in `server/container.ts` and in tests. ESLint `no-restricted-syntax` / `eslint-plugin-boundaries` enforces it.
- Platform specifics (Workers bindings, `getCloudflareContext`, `process.env`) are read **only** in `server/config/env.ts` and `server/container.ts`.

## Transactions (Unit of Work)
```ts
export interface TransactionManager { run<T>(work: (tx: Tx) => Promise<T>): Promise<T>; }
// service
await this.tx.run(async (tx) => {
  const order = await this.orders.getForUpdate(tx, orderId);
  order.startDesign(rc.actor);                 // entity enforces the rule
  await this.orders.saveStage(tx, order);      // conditional UPDATE … WHERE stage = :from
  await this.audit.record(tx, rc, order.lastEvent());
  await this.outbox.enqueue(tx, …);
});
```
Repositories take `tx` as their first argument for writes. Never open a transaction inside a repository.

## Errors
- Use the error class hierarchy in `server/lib/errors.ts` (`ValidationError`, `ForbiddenError`, `ConflictError`, …). Domain methods throw domain errors. Controllers map them with `toHttp()` / `toActionResult()`.
- **Never** `throw "string"` or a plain `Error` for expected business outcomes. **Never** swallow errors. Log once, at the edge, with the `requestId`.

## Module boundaries
- Each module exposes **only** `server/modules/<m>/index.ts` (services, public types, factory for the container). Everything else is private. Other modules must not deep-import it.
- No circular dependencies between modules (`madge --circular` runs in CI). If two modules need each other, extract a port or pass data through the caller.

## Style
- Prefer `readonly` fields and `private` constructors with static factories for value objects. Entities expose behaviour, not setters.
- Prefer early returns and guard clauses. No nesting beyond 3 levels.
- TSDoc on every public service method: what it does, who may call it, errors it throws.
- Names: classes `PascalCase` nouns. Methods are verbs that state intent (`approveProof`, not `update`). Booleans read as questions (`isLatest`, `canDecide`).
- **DRY with judgement:** duplicate twice, abstract on the third occurrence.
