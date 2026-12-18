import "server-only";

// Route inventory (prompt 15 task 2, security guide §7.4). Reads the source of every route handler
// (`app/**/route.ts`) and server action, lists what guards it, and reports what's missing. Pure:
// it works on a map of path → source text, so tests can feed it fixtures.

export type SourceFiles = ReadonlyMap<string, string>;

export interface RouteEntry {
  readonly kind: "route";
  readonly path: string;
  readonly file: string;
  readonly methods: readonly string[];
  readonly guard: string;
  readonly edge: string;
  readonly schema: string;
}

export interface ActionEntry {
  readonly kind: "action";
  readonly name: string;
  readonly file: string;
  readonly auth: string;
  readonly edge: string;
  readonly schema: string;
  readonly human: boolean;
}

export interface Inventory {
  readonly routes: readonly RouteEntry[];
  readonly actions: readonly ActionEntry[];
  readonly problems: readonly string[];
}

/** The only routes that may skip the edge limiter (guide §10.1): signed or secret-authenticated callers. */
export const EDGE_EXEMPT_ROUTES: readonly string[] = ["/api/payhere/notify", "/api/cron/[job]"];
/** Actions that sign in, sign up, send or check codes, or change credentials use the `auth` budget. */
const AUTH_ACTION = /^(customer\.(register|login|verify_email|password|email)|admin\.(login|mfa|invite\.accept|password))/u;
const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const NOT_ALLOWED = /methodNotAllowed|MethodNotAllowed/u;

const annotation = (source: string, tag: string): string | null => {
  const match = new RegExp(`@${tag}\\s*:?\\s*([^\\n*]+)`, "u").exec(source);
  return match?.[1]?.trim() ?? null;
};

/** `app/api/cron/[job]/route.ts` → `/api/cron/[job]` (route groups dropped). */
export function routePath(file: string): string {
  const parts = file.replace(/^app\//u, "").replace(/\/?route\.ts$/u, "").split("/").filter((p) => !/^\(.*\)$/u.test(p));
  return `/${parts.join("/")}`;
}

/** Exported HTTP methods and whether each is a real handler (not a 405 stub). */
function exportedMethods(source: string): { readonly live: string[]; readonly all: string[] } {
  const live: string[] = [];
  const all: string[] = [];
  for (const m of source.matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b([^\n]*)/gu)) {
    const [, method = "", rest = ""] = m;
    all.push(method);
    if (!NOT_ALLOWED.test(rest)) live.push(method);
  }
  return { live, all };
}

/** Rule checks: the messages whose condition is true, prefixed with what they're about. */
const failing = (subject: string, checks: readonly (readonly [boolean, string])[]): string[] =>
  checks.filter(([bad]) => bad).map(([, message]) => `${subject}: ${message}`);

const inlineEdge = (source: string): string | null => /handleRoute(?:<[^>]*>)?\([\s\S]{0,300}?edge:\s*"([a-z]+)"/u.exec(source)?.[1] ?? null;

/** The `edge:` of the `handleRoute` call in a route factory the file imports from server/http. */
function factoryEdge(source: string, files: SourceFiles): string | null {
  for (const m of source.matchAll(/import \{([^}]+)\} from "@\/server\/http\/([\w-]+)"/gu)) {
    const factory = files.get(`server/http/${m[2] ?? ""}.ts`) ?? "";
    const edge = /handleRoute(?:<[^>]*>)?\([\s\S]{0,300}?edge:\s*([^,}\n]+?)\s*,/u.exec(factory)?.[1]?.trim();
    if (edge) return /^"[a-z]+"$/u.test(edge) ? edge.slice(1, -1) : edge;
  }
  return null;
}

/** The route's edge budget: inline, from its factory, or `@edge-exempt` (CDN-cached static routes). */
const routeEdge = (source: string, files: SourceFiles): string | null =>
  inlineEdge(source) ?? factoryEdge(source, files) ?? (annotation(source, "edge-exempt") ? "none (cached)" : null);

function routeGuard(source: string): string | null {
  const reason = annotation(source, "public");
  return annotation(source, "guard") ?? (reason ? `public: ${reason}` : null);
}

function inspectRoute(file: string, source: string, files: SourceFiles, problems: string[]): RouteEntry | null {
  const { live, all } = exportedMethods(source);
  if (all.length === 0) return null;
  const path = routePath(file);
  const guard = routeGuard(source);
  const edge = routeEdge(source, files);
  const schema = annotation(source, "schema") ?? (live.some((m) => BODY_METHODS.has(m)) ? null : "n/a (no body)");
  problems.push(...failing(path, [
    [guard === null, "no @guard or @public annotation"],
    [edge === null, "no edge budget (handleRoute edge, or @edge-exempt with a reason)"],
    [edge === "exempt" && !EDGE_EXEMPT_ROUTES.includes(path), `edge "exempt" is only for ${EDGE_EXEMPT_ROUTES.join(", ")}`],
    [schema === null, "a body-taking route needs a @schema annotation"],
  ]));
  return { kind: "route", path, file, methods: live, guard: guard ?? "MISSING", edge: edge ?? "MISSING", schema: schema ?? "MISSING" };
}

/** Each `name: "…"` action definition: the text from its name up to its handler. */
function actionBlocks(source: string): { readonly name: string; readonly block: string; readonly before: string }[] {
  const out: { name: string; block: string; before: string }[] = [];
  for (const m of source.matchAll(/name: "([A-Za-z_.]+)"/gu)) {
    const start = m.index;
    const end = source.indexOf("handler", start);
    // The three lines above the definition, where a `// @public <reason>` comment goes.
    const before = source.slice(0, Math.max(0, source.lastIndexOf("\n", start))).split("\n").slice(-3).join("\n");
    out.push({ name: m[1] ?? "", block: source.slice(start, end === -1 ? undefined : end), before });
  }
  return out;
}

const field = (block: string, key: string): string | null => new RegExp(`${key}:\\s*"?([\\w.]+)"?`, "u").exec(block)?.[1] ?? null;

function inspectAction(file: string, a: { name: string; block: string; before: string }, strict: (name: string) => boolean, problems: string[]): ActionEntry {
  const auth = field(a.block, "auth") ?? "MISSING";
  const edge = field(a.block, "edge") ?? "api";
  const schema = field(a.block, "schema") ?? "MISSING";
  problems.push(...failing(a.name, [
    [auth === "MISSING", "no auth"],
    [auth === "public" && !/@public\b/u.test(`${a.before}\n${a.block}`), 'auth "public" needs a // @public <reason> comment'],
    [schema === "MISSING", "no schema"],
    [schema !== "MISSING" && !strict(schema), `schema ${schema} is not strict`],
    [AUTH_ACTION.test(a.name) && edge !== "auth", 'credential and code actions need edge "auth"'],
  ]));
  return { kind: "action", name: a.name, file, auth, edge, schema, human: /human:\s*true/u.test(a.block) };
}

/** Top-level `const X = …;` declarations (exported or not) across the sources, for the strictness check. */
function schemaDeclarations(files: SourceFiles): Map<string, string> {
  const decls = new Map<string, string>();
  for (const source of files.values()) {
    for (const m of source.matchAll(/^(?:export )?const (\w+)\s*(?::[^=]+)?=\s*([\s\S]*?);\s*$/gmu)) decls.set(m[1] ?? "", m[2] ?? "");
  }
  return decls;
}

/** A Zod schema refuses unknown keys: `strictObject`, `.strict()`, or derived from / a union of strict ones. */
export function strictnessChecker(files: SourceFiles): (name: string) => boolean {
  const decls = schemaDeclarations(files);
  const memo = new Map<string, boolean>();
  const isStrict = (name: string, depth = 0): boolean => {
    const known = memo.get(name);
    if (known !== undefined) return known;
    const decl = decls.get(name);
    let result = false;
    if (decl && depth < 8) {
      if (/strictObject\(|\.strict\(\)/u.test(decl)) result = true;
      else {
        const base = /^(\w+)\s*(?:\.\s*(?:extend|safeExtend|pick|omit|partial|required|refine|superRefine|transform)\(|$)/u.exec(decl.trim())?.[1];
        const members = /z\.(?:discriminatedUnion|union)\(/u.test(decl) ? [...decl.matchAll(/\b([A-Z]\w+)\b/gu)].map((x) => x[1] ?? "").filter((n) => decls.has(n)) : [];
        result = base ? isStrict(base, depth + 1) : members.length > 0 && members.every((n) => isStrict(n, depth + 1));
      }
    }
    memo.set(name, result);
    return result;
  };
  return (name) => isStrict(name);
}

const isRouteFile = (file: string): boolean => /^app\/.*\/route\.ts$/u.test(file) && !file.includes("__tests__");
const isActionFile = (file: string): boolean =>
  (/^app\/.*actions\.ts$/u.test(file) || /^server\/http\/[\w-]+-actions?\.ts$/u.test(file)) && !file.includes("__tests__");

/** Builds the inventory and the list of contract violations. */
export function buildInventory(files: SourceFiles): Inventory {
  const problems: string[] = [];
  const strict = strictnessChecker(files);
  const routes: RouteEntry[] = [];
  const actions: ActionEntry[] = [];
  for (const [file, source] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    if (isRouteFile(file)) {
      const entry = inspectRoute(file, source, files, problems);
      if (entry) routes.push(entry);
    } else if (isActionFile(file)) {
      for (const block of actionBlocks(source)) actions.push(inspectAction(file, block, strict, problems));
    }
  }
  return { routes, actions, problems };
}

export const INVENTORY_START = "<!-- route-inventory:start (generated by `npm run routes:write`; do not edit) -->";
export const INVENTORY_END = "<!-- route-inventory:end -->";

/** The generated markdown section for docs/routes.md. */
export function renderInventory(inv: Inventory): string {
  const routeRows = inv.routes.map((r) => `| \`${r.path}\` | ${r.methods.join(", ") || "none (405 only)"} | ${r.guard} | \`${r.edge}\` | ${r.schema} |`);
  const actionRows = inv.actions.map((a) => `| \`${a.name}\` | ${a.auth} | \`${a.edge}\` | \`${a.schema}\` | ${a.human ? "yes" : ""} | \`${a.file}\` |`);
  return [
    INVENTORY_START,
    "",
    `### Route handlers (${inv.routes.length})`,
    "",
    "| Path | Methods | Guard | Edge | Schema |",
    "|---|---|---|---|---|",
    ...routeRows,
    "",
    `### Server actions (${inv.actions.length})`,
    "",
    "| Action | Auth | Edge | Schema | Turnstile | File |",
    "|---|---|---|---|---|---|",
    ...actionRows,
    "",
    INVENTORY_END,
  ].join("\n");
}

/** docs/routes.md with its generated section replaced (or appended when missing). */
export function withInventory(doc: string, section: string): string {
  const start = doc.indexOf(INVENTORY_START);
  const end = doc.indexOf(INVENTORY_END);
  if (start === -1 || end === -1) return `${doc.trimEnd()}\n\n## Generated inventory\n\n${section}\n`;
  return `${doc.slice(0, start)}${section}${doc.slice(end + INVENTORY_END.length)}`;
}
