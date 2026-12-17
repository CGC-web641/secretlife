import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { buildInventory, INVENTORY_END, INVENTORY_START, renderInventory, routePath, withInventory } from "@/server/tools/route-inventory";

// Prompt 15 task 2: the route inventory and its contract checks (security guide §7.4).

const STRICT = "export const Input = z.strictObject({ name: z.string() });\n";
const LOOSE = "export const Loose = z.object({ name: z.string() });\n";
const fixture = (extra: Record<string, string>) => new Map(Object.entries({ "shared/schemas/x.ts": STRICT + LOOSE, ...extra }));

const goodRoute = `// @guard: staff session
// @schema: Input
export const POST = handleRoute({ name: "x", edge: "write" }, async () => new Response());
export const GET = methodNotAllowed;
`;
const action = (props: string, comment = "") => `${comment}\nexport async function a() {\n  return performAction({\n    name: "test.thing", ${props}\n    handler: async () => 1,\n  }, form);\n}\n`;

describe("route inventory", () => {
  it("maps file paths to URLs, dropping route groups", () => {
    expect(routePath("app/(store)/api/x/[id]/route.ts")).toBe("/api/x/[id]");
    expect(routePath("app/api/cron/[job]/route.ts")).toBe("/api/cron/[job]");
  });

  it("accepts a guarded route with a schema and an edge budget, and lists only its live methods", () => {
    const inv = buildInventory(fixture({ "app/api/x/route.ts": goodRoute }));
    expect(inv.problems).toEqual([]);
    expect(inv.routes).toEqual([expect.objectContaining({ path: "/api/x", methods: ["POST"], edge: "write", schema: "Input" })]);
  });

  it.each([
    ["no guard", goodRoute.replace("// @guard: staff session\n", ""), "no @guard or @public"],
    ["no schema on a body route", goodRoute.replace("// @schema: Input\n", ""), "needs a @schema"],
    ["no edge budget", goodRoute.replace(', edge: "write"', ""), "no edge budget"],
    ["exempt outside the allowlist", goodRoute.replace('"write"', '"exempt"'), 'edge "exempt" is only for'],
  ])("fails a route with %s", (_label, source, message) => {
    expect(buildInventory(fixture({ "app/api/x/route.ts": source })).problems.join("\n")).toContain(message);
  });

  it("allows exempt for the PayHere notify route", () => {
    const source = goodRoute.replace('"write"', '"exempt"');
    expect(buildInventory(fixture({ "app/api/payhere/notify/route.ts": source })).problems).toEqual([]);
  });

  it("reads the edge budget from a route factory in server/http", () => {
    const files = fixture({
      "app/api/y/route.ts": '// @public: test\nimport { yRoute } from "@/server/http/y-route";\nexport const GET = yRoute();\n',
      "server/http/y-route.ts": 'export function yRoute() {\n  return handleRoute({ name: `y.${x}`, edge: "api", ...options }, h);\n}\n',
    });
    expect(buildInventory(files)).toMatchObject({ problems: [], routes: [{ edge: "api" }] });
  });

  it.each([
    ["a non-strict schema", action('schema: Loose, auth: "staff",'), "is not strict"],
    ["no schema", action('auth: "staff",'), "no schema"],
    ["public without a reason", action('schema: Input, auth: "public",'), "needs a // @public <reason>"],
  ])("fails an action with %s", (_label, source, message) => {
    expect(buildInventory(fixture({ "app/admin/actions.ts": source })).problems.join("\n")).toContain(message);
  });

  it("accepts a public action with a reason and defaults its edge budget to api", () => {
    const source = action('schema: Input, auth: "public",').replace('    name: "test.thing"', '    // @public: anyone may try\n    name: "test.thing"');
    const inv = buildInventory(fixture({ "app/x/actions.ts": source }));
    expect(inv.problems).toEqual([]);
    expect(inv.actions).toEqual([expect.objectContaining({ name: "test.thing", auth: "public", edge: "api", human: false })]);
  });

  it("requires the auth budget on credential and code actions", () => {
    const source = action('schema: Input, auth: "staff",').replace("test.thing", "admin.login");
    expect(buildInventory(fixture({ "app/admin/actions.ts": source })).problems.join("\n")).toContain('need edge "auth"');
  });

  it("treats aliases and derived schemas of strict ones as strict", () => {
    const schemas = `${STRICT}const Shape = Input.extend({ more: z.string() });\nexport const Alias = Shape;\n`;
    const files = new Map(Object.entries({ "shared/schemas/x.ts": schemas, "app/x/actions.ts": action('schema: Alias, auth: "staff",') }));
    expect(buildInventory(files).problems).toEqual([]);
  });

  it("replaces only the generated section of the document", () => {
    const section = renderInventory(buildInventory(fixture({ "app/api/x/route.ts": goodRoute })));
    const doc = `# Routes\n\nHand-written.\n\n${INVENTORY_START}\nold\n${INVENTORY_END}\n\nAfter.\n`;
    const out = withInventory(doc, section);
    expect(out).toContain("Hand-written.");
    expect(out).toContain("After.");
    expect(out).toContain("| `/api/x` | POST | staff session | `write` | Input |");
    expect(out).not.toContain("old");
  });
});

describe("the real codebase", () => {
  const files = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      if (["node_modules", "__tests__", "migrations"].includes(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/u.test(name)) files.set(relative(".", full).split(sep).join("/"), readFileSync(full, "utf8"));
    }
  };
  for (const root of ["app", "server", "shared"]) walk(root);
  const inv = buildInventory(files);

  it("has no contract violations", () => {
    expect(inv.problems).toEqual([]);
  });

  it("lists every route under app/api", () => {
    const routeFiles = [...files.keys()].filter((f) => /^app\/api\/.*\/route\.ts$/u.test(f));
    expect(inv.routes.map((r) => r.file)).toEqual(expect.arrayContaining(routeFiles));
  });

  it("matches the generated section of docs/routes.md (run npm run routes:write)", () => {
    const doc = readFileSync("docs/routes.md", "utf8");
    expect(withInventory(doc, renderInventory(inv))).toBe(doc);
  });

  it("exempts only the PayHere notify and cron routes from the edge limiter", () => {
    expect(inv.routes.filter((r) => r.edge === "exempt").map((r) => r.path).sort()).toEqual(["/api/cron/[job]", "/api/payhere/notify"]);
  });

});
