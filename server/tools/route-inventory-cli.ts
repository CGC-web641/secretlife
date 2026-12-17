import "server-only";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { buildInventory, renderInventory, withInventory } from "./route-inventory";

// `npm run routes:check` (CI) and `npm run routes:write`. Exit 1 on any contract violation, or
// (check mode) when docs/routes.md's generated section is out of date.

const ROOTS = ["app", "server", "shared"];
const DOC = "docs/routes.md";
const SKIP = new Set(["node_modules", ".next", "__tests__", "migrations"]);

function walk(dir: string, out: Map<string, string>): void {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/u.test(name)) out.set(relative(".", full).split(sep).join("/"), readFileSync(full, "utf8"));
  }
}

const files = new Map<string, string>();
for (const root of ROOTS) walk(root, files);
const inventory = buildInventory(files);
const doc = readFileSync(DOC, "utf8");
const updated = withInventory(doc, renderInventory(inventory));
const write = process.argv.includes("--write");

for (const problem of inventory.problems) console.error(`✗ ${problem}`);
if (write && updated !== doc) writeFileSync(DOC, updated);
const stale = !write && updated !== doc;
if (stale) console.error(`✗ ${DOC} is out of date: run npm run routes:write`);
console.info(`${inventory.routes.length} routes, ${inventory.actions.length} actions, ${inventory.problems.length} problems`);
process.exitCode = inventory.problems.length > 0 || stale ? 1 : 0;
