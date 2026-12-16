import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Prompt 13 acceptance: no mock data is left in the app. The demo records now live only in the
// dev seed (server/db/seed/data); nothing may import the old shared mock-data module again.

const ROOT = process.cwd();
/** This file names the forbidden path in its own self-test, so it skips itself. */
const SELF = join("shared", "__tests__", "no-mock-data.unit.test.ts");
const SOURCE_DIRS = ["app", "features", "components", "lib", "server", "shared", "tests", "worker"];
const SKIP = new Set(["node_modules", ".next", ".open-next", "coverage", "migrations"]);
/** `shared/mock-data`, `shared/mock-data.ts` or `@/shared/mock-data/...`, in any import or require. */
const MOCK_IMPORT = /(?:from|import|require)\s*\(?\s*["'][^"']*shared\/mock-data[^"']*["']/;

function sourceFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.(ts|tsx|mts|js|mjs)$/.test(name)) out.push(path);
  }
  return out;
}

describe("mock data", () => {
  it("is gone from shared/", () => {
    expect(existsSync(join(ROOT, "shared/mock-data.ts"))).toBe(false);
    expect(existsSync(join(ROOT, "shared/mock-data"))).toBe(false);
  });

  it("is imported nowhere", () => {
    const offenders = SOURCE_DIRS.flatMap((dir) => sourceFiles(join(ROOT, dir)))
      .filter((file) => relative(ROOT, file) !== SELF)
      .filter((file) => MOCK_IMPORT.test(readFileSync(file, "utf8")))
      .map((file) => relative(ROOT, file));
    expect(offenders).toEqual([]);
  });

  it("detects such an import (the check itself works)", () => {
    expect(MOCK_IMPORT.test('import { orders } from "@/shared/mock-data/orders";')).toBe(true);
    expect(MOCK_IMPORT.test('import x from "../shared/mock-data";')).toBe(true);
    expect(MOCK_IMPORT.test('import { orders } from "@/server/db/seed/data/orders";')).toBe(false);
  });

  it("leaves no mock helpers in the admin pages", () => {
    const admin = sourceFiles(join(ROOT, "app/admin")).filter((file) => /mockOrders|mockOrderTotal|from "@\/shared\/mock/.test(readFileSync(file, "utf8")));
    expect(admin.map((file) => relative(ROOT, file))).toEqual([]);
  });
});
