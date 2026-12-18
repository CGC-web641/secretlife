---
paths:
  - "**/*.ts"
  - "**/*.tsx"
---

# TypeScript Rules
- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` stay on. **No `any`**: use `unknown` and narrow with Zod or type guards. No `@ts-ignore`/`@ts-expect-error` without a linked issue and a reason.
- No non-null assertion `!`. Handle the `undefined` case or throw a typed error.
- Exhaustiveness: `switch` on a union ends with `default: return assertNever(x)`.
- Prefer `type` for unions and data shapes, `interface` for ports and class contracts. Prefer `readonly` arrays and properties for inputs and DTOs.
- Infer types from Zod schemas (`z.infer<typeof Schema>`). Don't write the same shape twice.
- Use **branded types** for IDs and money: `type OrderId = string & { readonly __brand: 'OrderId' }`, `type Cents = number & { readonly __brand: 'Cents' }`. Never pass a raw `string` where an `OrderId` is expected.
- `async` functions always return `Promise<T>` with an explicit return type on exported functions and public methods.
- No floating promises (`@typescript-eslint/no-floating-promises`). Fire-and-forget work goes through `waitUntil`.
- Dates: `Date` in UTC internally. Format with `Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo' })` at the edge only.
- Imports use the path aliases (`@/server/...`, `@/shared/...`). No deep relative chains (`../../../`).
