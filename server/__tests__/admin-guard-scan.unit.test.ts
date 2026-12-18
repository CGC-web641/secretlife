import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Prompt 03 acceptance: no admin page or server action is reachable without a guard.
// Pages in app/admin/(panel) must call requireAdminPage/loadAsAdmin; the sign-in pages in
// app/admin/(auth) are public by design and listed here explicitly. Every server action must go
// through performAction (origin check, strict schema, session actor) and declare its auth.

const root = fileURLToPath(new URL("../../", import.meta.url));
const adminDir = join(root, "app", "admin");

const PUBLIC_ADMIN_PAGES = new Set([
  "(auth)/login/page.tsx",
  "(auth)/2fa/page.tsx",
  "(auth)/2fa/setup/page.tsx",
  "(auth)/invite/[token]/page.tsx",
  "(auth)/reset/[token]/page.tsx",
  "(auth)/forgot-password/page.tsx",
]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const rel = (path: string): string => relative(adminDir, path).split(sep).join("/");
const adminFiles = walk(adminDir);
const pages = adminFiles.filter((path) => path.endsWith("page.tsx"));
const actionFiles = walk(join(root, "app")).filter((path) => path.endsWith("actions.ts"));

describe("admin guard scan", () => {
  it("finds the admin pages and actions", () => {
    expect(pages.length).toBeGreaterThanOrEqual(PUBLIC_ADMIN_PAGES.size + 7);
    expect(actionFiles.length).toBeGreaterThanOrEqual(2);
  });

  it.each(pages.map((path) => [rel(path), path]))("guards %s", (name, path) => {
    if (PUBLIC_ADMIN_PAGES.has(name)) return;
    expect(name.startsWith("(panel)/"), `${name} must live in app/admin/(panel)`).toBe(true);
    expect(readFileSync(path, "utf8")).toMatch(/\b(requireAdminPage|loadAsAdmin)\(/);
  });

  it("guards the panel layout", () => {
    expect(readFileSync(join(adminDir, "(panel)", "layout.tsx"), "utf8")).toMatch(/\brequireAdminPage\(/);
  });

  it("lists only public pages that exist", () => {
    const names = new Set(pages.map(rel));
    for (const page of PUBLIC_ADMIN_PAGES) expect(names.has(page), page).toBe(true);
  });

  it.each(actionFiles.map((path) => [relative(root, path).split(sep).join("/"), path]))("routes every action in %s through its realm's runner", (name, path) => {
    const source = readFileSync(path, "utf8");
    const code = source.split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");
    expect(source.startsWith('"use server";'), `${name} must start with "use server"`).toBe(true);
    // Staff actions read only the staff cookie (performAction); storefront actions only the customer one.
    const isAdmin = name.startsWith("app/admin/");
    const exported = code.match(/^export async function \w+/gm) ?? [];
    const performed = code.match(isAdmin ? /\bperformAction\(/g : /\bperformCustomerAction\(/g) ?? [];
    const declared = code.match(isAdmin ? /\bauth: "(public|staff)"/g : /\bauth: "(public|customer)"/g) ?? [];
    expect(code, "one realm per file").not.toMatch(isAdmin ? /performCustomerAction/ : /\bperformAction\(/);
    expect(exported.length).toBeGreaterThan(0);
    expect(performed.length, "one performAction per exported action").toBe(exported.length);
    expect(declared.length, "every action declares auth").toBe(exported.length);
    expect(code, "no other exports from a server action file").not.toMatch(/^export (const|let|default|\{)/m);
    if (name.includes("(panel)") || name.startsWith("app/(store)/account/")) expect(code).not.toMatch(/auth: "public"/);
  });
});

describe("customer account guard scan", () => {
  const accountDir = join(root, "app", "(store)", "account");
  const accountPages = walk(accountDir).filter((path) => path.endsWith("page.tsx"));

  it("finds the account pages", () => {
    expect(accountPages.length).toBeGreaterThanOrEqual(7);
  });

  it("guards the account layout", () => {
    expect(readFileSync(join(accountDir, "layout.tsx"), "utf8")).toMatch(/\brequireCustomerPage\(/);
  });

  it.each(accountPages.map((path) => [relative(accountDir, path).split(sep).join("/"), path]))("guards account page %s", (_name, path) => {
    expect(readFileSync(path, "utf8")).toMatch(/\b(requireCustomerPage|loadAsCustomer)\(/);
  });

  it.each(walk(join(root, "app", "(store)", "proof")).filter((path) => path.endsWith("page.tsx")).map((path) => [relative(root, path).split(sep).join("/"), path]))("guards proof page %s", (_name, path) => {
    expect(readFileSync(path, "utf8")).toMatch(/\brequireCustomerPage\(/);
  });

  it("gates checkout on a verified customer", () => {
    expect(readFileSync(join(root, "app", "(checkout)", "checkout", "page.tsx"), "utf8")).toMatch(/requireCustomerPage\("\/checkout", \{ verified: true \}\)/);
  });
});
