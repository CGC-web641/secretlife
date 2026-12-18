import boundaries from "eslint-plugin-boundaries";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const TEST_FILES = ["**/__tests__/**", "**/*.test.ts", "**/*.test.tsx", "tests/**"];

// Architecture layers (CLAUDE.md, solid-oop rules). Imports must point "down" this list.
// server/container.ts is a file, which boundaries elements can't classify; CONTAINER_IMPORT guards it.
const ELEMENTS = [
  { type: "http", pattern: "server/http" },
  { type: "config", pattern: "server/config" },
  { type: "module", pattern: "server/modules/*", capture: ["module"] },
  { type: "adapter", pattern: "server/adapters" },
  { type: "lib", pattern: "server/lib" },
  // The dev seed and the create-owner script are composition roots for CLIs: they sit above the
  // db layer and may use module services (auth, identity-shared) like the container does.
  { type: "seed", pattern: "server/db/seed" },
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

// Frontend layers (docs/adr/0004). app/ composes; features own behaviour; components/ui is feature-free.
const UI_ELEMENTS = [
  { type: "route", pattern: "app" },
  { type: "feature", pattern: "features/*", capture: ["feature"] },
  { type: "layout", pattern: "components/layout" },
  { type: "ui", pattern: "components/ui" },
  { type: "ui-lib", pattern: "lib" },
  // Client-safe code shared with the server (form schemas, formatting, mock data until the services land).
  { type: "shared", pattern: "shared" },
];
const UI_FILES = ["app/**/*.{ts,tsx}", "features/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"];
const FEATURE_INTERNALS = {
  group: ["@/features/*/*"],
  message: "Import a feature only through its index (@/features/<name>); inside a feature use relative paths.",
};
const NO_SERVER_IN_CLIENT_SAFE = {
  group: ["@/server/*", "@/server/**"],
  message: "Client-safe code must not import server code.",
};

const SHARED_IS_A_LEAF = {
  group: ["@/app/*", "@/app/**", "@/features/*", "@/features/**", "@/components/*", "@/components/**", "@/lib/*"],
  message: "shared/ is imported by both the UI and the server, so it must not import UI code.",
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

  // No raw HTML injection. JSON-LD goes through components/ui/JsonLd.tsx, the one exception.
  {
    files: ["**/*.tsx"],
    rules: { "react/no-danger": "error" },
  },
  {
    files: ["components/ui/JsonLd.tsx"],
    rules: { "react/no-danger": "off" },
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
            allow("http", ["lib", "domain", "shared"]),
            allow("config", ["lib", "shared"]),
            allow("module", ["module", "adapter", "lib", "db", "domain", "shared"]),
            allow("adapter", ["adapter", "lib", "db", "domain", "shared"]),
            allow("lib", ["lib", "adapter", "db", "domain", "shared"]),
            allow("db", ["db", "shared"]),
            allow("seed", ["seed", "db", "domain", "adapter", "lib", "config", "module", "shared"]),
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
    files: ["server/http/**/*.ts", "worker/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [DEEP_RELATIVE, MODULE_INTERNALS] }] },
  },

  // Composition roots may construct concrete classes.
  {
    files: ["server/container.ts", "server/modules/*/index.ts"],
    rules: { "no-restricted-syntax": "off" },
  },

  // shared/ stays client-safe and is a leaf: both the UI and the server import it, so it imports neither.
  {
    files: ["shared/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [DEEP_RELATIVE, NO_SERVER_IN_CLIENT_SAFE, SHARED_IS_A_LEAF] }] },
  },

  // Frontend layers: route -> layout -> feature -> ui -> lib. Features talk to each other only through index.ts.
  {
    files: UI_FILES,
    plugins: { boundaries },
    settings: {
      "boundaries/elements": UI_ELEMENTS,
      "import/resolver": { typescript: { alwaysTryTypes: true } },
    },
    rules: {
      "no-restricted-imports": ["error", { patterns: [DEEP_RELATIVE, FEATURE_INTERNALS] }],
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            allow("route", ["route", "layout", "feature", "ui", "ui-lib", "shared"]),
            allow("layout", ["layout", "feature", "ui", "ui-lib", "shared"]),
            allow("feature", ["feature", "ui", "ui-lib", "shared"]),
            allow("ui", ["ui", "ui-lib", "shared"]),
            allow("ui-lib", ["ui-lib", "shared"]),
          ],
        },
      ],
    },
  },
  // features/, components/ and lib/ are client-safe: no server code.
  {
    files: ["features/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [DEEP_RELATIVE, FEATURE_INTERNALS, NO_SERVER_IN_CLIENT_SAFE] }] },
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
