import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("./", import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${root}` },
      // Next.js resolves `server-only` itself; outside Next it would throw on import.
      { find: /^server-only$/, replacement: `${root}tests/setup/server-only.ts` },
    ],
  },
  test: {
    environment: "node",
    restoreMocks: true,
    // PGlite boots a full Postgres in WebAssembly; give the first migration time.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["server/**/*.unit.test.ts", "shared/**/*.unit.test.ts", "lib/**/*.unit.test.ts", "worker/**/*.unit.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "int",
          include: ["server/**/*.int.test.ts", "tests/contracts/**/*.test.ts", "tests/setup/**/*.int.test.ts"],
        },
      },
      {
        extends: true,
        test: { name: "route", include: ["app/**/*.route.test.ts", "server/http/**/*.route.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["tests/ui/**/*.ui.test.tsx"],
          setupFiles: ["tests/setup/ui.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["server/**/*.ts", "shared/**/*.ts", "lib/**/*.ts"],
      // shared/mock-data is fixture data that goes away as the services land.
      exclude: ["**/__tests__/**", "server/db/migrations/**", "server/db/schema/**", "shared/mock-data/**", "**/*.d.ts"],
      reporter: ["text-summary", "html"],
      thresholds: {
        "server/modules/**": { lines: 85, branches: 80 },
        // Staff auth and the shared password code (prompt 03).
        "server/modules/auth/**": { lines: 95, branches: 90 },
        "server/modules/identity-shared/**": { lines: 95, branches: 90 },
        // Customer accounts (prompt 03B): auth-critical.
        "server/modules/customers/**": { lines: 95, branches: 90 },
        // Pricing (prompt 05): every amount shown or charged comes from here.
        "server/modules/pricing/**": { lines: 95, branches: 95 },
        // Checkout (prompt 07): order creation and the customer's order view.
        "server/modules/checkout/**": { lines: 95, branches: 90 },
        // Payments (prompt 08): the only code that marks a card order paid.
        "server/modules/payments/**": { lines: 95, branches: 95 },
        // Orders (prompt 09): the state machine decides every stage change.
        "server/modules/orders/domain/order-state-machine.ts": { lines: 100, branches: 100, functions: 100 },
      },
    },
  },
});
