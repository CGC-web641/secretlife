import "server-only";
import { EDGE_LIMITS, type EdgeGroup, type EdgeLimiter } from "./types";

/**
 * Test double with the bindings' budgets (fixed windows that never roll over), or a forced answer:
 * `denyAll()` simulates a flood, `allowAll()` turns counting off. Records every call.
 */
export class FakeEdgeLimiter implements EdgeLimiter {
  readonly calls: { readonly group: EdgeGroup; readonly key: string }[] = [];
  private readonly counts = new Map<string, number>();
  private forced: boolean | null = null;

  async check(group: EdgeGroup, key: string): Promise<boolean> {
    this.calls.push({ group, key });
    if (this.forced !== null) return this.forced;
    const id = `${group}|${key}`;
    const count = (this.counts.get(id) ?? 0) + 1;
    this.counts.set(id, count);
    return count <= EDGE_LIMITS[group].limit;
  }

  denyAll(): this {
    this.forced = false;
    return this;
  }

  allowAll(): this {
    this.forced = true;
    return this;
  }
}
