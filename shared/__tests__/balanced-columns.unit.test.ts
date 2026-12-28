import { describe, expect, it } from "vitest";
import { balancedColumns, HOME_NEW_ARRIVALS } from "../catalog";

/** Rows the grid makes: full rows of `cols`, then what is left (centred). */
function rows(count: number): number[] {
  const cols = balancedColumns(count);
  const out: number[] = [];
  for (let left = count; left > 0; left -= cols) out.push(Math.min(cols, left));
  return out;
}

describe("balancedColumns", () => {
  it.each([
    [1, [1]],
    [2, [2]],
    [3, [3]],
    [4, [4]],
    [5, [3, 2]],
    [6, [3, 3]],
    [7, [4, 3]],
    [8, [4, 4]],
  ])("%i new arrivals sit in rows of %j", (count, expected) => {
    expect(rows(count)).toEqual(expected);
  });

  it("the home page asks for at most two full rows", () => {
    expect(HOME_NEW_ARRIVALS).toBe(8);
    expect(rows(HOME_NEW_ARRIVALS)).toHaveLength(2);
  });
});
