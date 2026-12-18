import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EDGE_LIMITS } from "@/server/adapters/edge-limit/types";

// Prompt 17: `ratelimits` isn't inherited by wrangler env blocks, so each environment must declare
// every binding the edge limiter reads, with the budgets in EDGE_LIMITS.

interface RateLimitBinding { readonly name: string; readonly namespace_id: string; readonly simple: { readonly limit: number; readonly period: number } }
interface WranglerEnv { readonly ratelimits?: readonly RateLimitBinding[] }
type Wrangler = WranglerEnv & { readonly env?: Readonly<Record<string, WranglerEnv>> };

const wrangler = JSON.parse(
  readFileSync("wrangler.jsonc", "utf8").split("\n").filter((line) => !line.trim().startsWith("//")).join("\n"),
) as Wrangler;

const environments: [string, WranglerEnv][] = [["top level (dev, preview)", wrangler], ...Object.entries(wrangler.env ?? {})];
const expected = Object.values(EDGE_LIMITS).map(({ binding, limit, periodSeconds }) => ({ name: binding, simple: { limit, period: periodSeconds } })).sort((a, b) => a.name.localeCompare(b.name));

describe("wrangler.jsonc rate-limit bindings", () => {
  it("has staging and production blocks", () => {
    expect(Object.keys(wrangler.env ?? {}).sort()).toEqual(["production", "staging"]);
  });

  it.each(environments)("%s declares every edge binding with its budget", (_name, env) => {
    const actual = (env.ratelimits ?? []).map(({ name, simple }) => ({ name, simple })).sort((a, b) => a.name.localeCompare(b.name));
    expect(actual).toEqual(expected);
  });

  it("gives every binding in every environment its own namespace", () => {
    const ids = environments.flatMap(([, env]) => (env.ratelimits ?? []).map((r) => r.namespace_id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[0-9]+$/u);
  });
});
