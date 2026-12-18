import "server-only";
import { readFileSync, writeFileSync } from "node:fs";
import { buildInventory, renderInventory, withInventory } from "./route-inventory";
import { readSourceTree } from "./source-tree";

// `npm run routes:check` (CI) and `npm run routes:write`. Exit 1 on any contract violation, or
// (check mode) when docs/routes.md's generated section is out of date.

const ROOTS = ["app", "server", "shared"];
const DOC = "docs/routes.md";
const SKIP = new Set(["node_modules", ".next", "__tests__", "migrations"]);

const inventory = buildInventory(readSourceTree(ROOTS, SKIP));
const doc = readFileSync(DOC, "utf8");
const updated = withInventory(doc, renderInventory(inventory));
const write = process.argv.includes("--write");

for (const problem of inventory.problems) console.error(`✗ ${problem}`);
if (write && updated !== doc) writeFileSync(DOC, updated);
const stale = !write && updated !== doc;
if (stale) console.error(`✗ ${DOC} is out of date: run npm run routes:write`);
console.info(`${inventory.routes.length} routes, ${inventory.actions.length} actions, ${inventory.problems.length} problems`);
process.exitCode = inventory.problems.length > 0 || stale ? 1 : 0;
