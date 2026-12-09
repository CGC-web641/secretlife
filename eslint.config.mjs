import boundaries from "eslint-plugin-boundaries";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const TEST_FILES = ["**/__tests__/**", "**/*.test.ts", "tests/**"];

// Architecture layers (CLAUDE.md, solid-oop rules). Imports must point "down" this list.
// server/container.ts is a file, which boundaries elements can't classify; CONTAINER_IMPORT guards it.
const ELEMENTS = [
  { type: "http", pattern: "server/http" },
  { type: "config", pattern: "server/config" },
  { type: "module", pattern: "server/modules/*", capture: ["module"] },
  { type: "adapter", pattern: "server/adapters" },
  { type: "lib", pattern: "server/lib" },
  { type: "db", pattern: "server/db" },
  { type: "domain", pattern: "server/domain" },
  { type: "shared", pattern: "shared" },
];

const DEEP_RELATIVE = { group: ["../../*"], message: "Use the @/ path alias instead of deep relative imports." };
const MODULE_INTERNALS = {
  group: ["@/server/modules/*/*", "!@/server/modules/*/index"],
  message: "Import another module only through its index (@/server/modules/<name>).",
};
const CONTAINER_IMPORT = {
  group: ["@/server/container"],
  message: "Only server/http and app/ use the composition root; services receive ports instead.",
};

const allow = (from, to) => ({ from: { element: { type: from } }, allow: { to: { element: { types: to } } } });

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      ".next/**", "out/**", "build/**", "coverage/**", ".open-next/**", ".wrangler/**",
      "next-env.d.ts", "SecretLife-Frames-UI/**", "validation/**", "server/db/migrations/**",
    ],
  },

  // Everything TypeScript: no escape hatches (typescript rules).
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": ["error", { "ts-expect-error": "allow-with-description", minimumDescriptionLength: 10 }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
      "no-eval": "error",
      "no-implied-eval": "error",
    },
  },

  // Server, shared and worker code: type-aware rules, size limits, layer boundaries.
  {
    files: ["server/**/*.ts", "shared/**/*.ts", "worker/**/*.ts"],
    plugins: { boundaries },
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    settings: {
      "boundaries/elements": ELEMENTS,
      "import/resolver": { typescript: { alwaysTryTypes: true } },
    },
    rules: {
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      complexity: ["error", 10],
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": ["error", { max: 40, skipBlankLines: true, skipComments: true }],
      "max-params": ["error", 4],
      "max-depth": ["error", 3],
      "no-restricted-imports": [
        "error",
        {
          patterns: [DEEP_RELATIVE, MODULE_INTERNALS, CONTAINER_IMPORT],
        },
      ],
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            allow("http", ["lib", "domain"]),
            allow("config", ["lib", "shared"]),
            allow("module", ["module", "adapter", "lib", "db", "domain", "shared"]),
            allow("adapter", ["adapter", "lib", "db", "domain", "shared"]),
            allow("lib", ["lib", "adapter", "db", "domain", "shared"]),
            allow("db", ["db"]),
            allow("domain", ["domain", "lib", "adapter", "shared"]),
            allow("shared", ["shared"]),
          ],
        },
      ],
    },
  },

  // Concrete adapters and repositories are built only in the composition root (and tests).
  {
    files: ["server/modules/**/*.ts", "server/http/**/*.ts", "server/domain/**/*.ts", "server/config/**/*.ts", "app/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name=/^(R2|Memory|Resend|Postgres|Drizzle|Fake|System|Crypto|Seeded)[A-Z]/]",
          message: "Construct concrete adapters/repositories only in server/container.ts (or a module's index factory).",
        },
        {
          selector: "MemberExpression[object.name='Math'][property.name='random']",
          message: "Use the injected Random port.",
        },
      ],
    },
  },

  // The domain never touches frameworks, drivers or the network (dependency inversion).
  {
    files: ["server/domain/**/*.ts", "server/modules/**/domain/**/*.ts", "server/modules/**/*.service.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: ["drizzle-orm", "@neondatabase/serverless", "aws4fetch", "next", "@opennextjs/cloudflare"],
          patterns: [
            { group: ["next/*", "drizzle-orm/*", "@/server/db/schema", "@/server/db/schema/*"], message: "Domain and services stay framework- and table-free; go through a port." },
            DEEP_RELATIVE,
            MODULE_INTERNALS,
            CONTAINER_IMPORT,
          ],
        },
      ],
    },
  },

  // The HTTP edge builds the per-request container.
  {
    files: ["server/http/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [DEEP_RELATIVE, MODULE_INTERNALS] }] },
  },

  // Composition roots may construct concrete classes.
  {
    files: ["server/container.ts", "server/modules/*/index.ts"],
    rules: { "no-restricted-syntax": "off" },
  },

  // shared/ and UI code must stay client-safe.
  {
    files: ["shared/**/*.ts", "components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@/server/*", "@/server/**"], message: "Client-safe code must not import server code." }] },
      ],
    },
  },

  // Tests may construct fakes, use longer functions and reach into internals.
  {
    files: TEST_FILES,
    rules: {
      "no-restricted-syntax": "off",
      "max-lines-per-function": "off",
      "max-lines": "off",
      "boundaries/dependencies": "off",
      "no-restricted-imports": "off",
      "@typescript-eslint/explicit-module-boundary-types": "off",
    },
  },
];

export default eslintConfig;
