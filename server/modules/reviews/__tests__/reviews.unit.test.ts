import { describe, expect, it } from "vitest";
import { reviewerName } from "../domain/author-name";
import { summarise } from "../domain/summary";

describe("reviewerName", () => {
  it.each([
    ["Nimali Perera", "Nimali P."],
    ["  nimali   sanduni  perera ", "nimali P."],
    ["Kasun", "Kasun"],
    ["", "Customer"],
    ["ශානි ප්‍රනාන්දු", "ශානි ප."],
  ])("shows %j as %j", (full, shown) => {
    expect(reviewerName(full)).toBe(shown);
  });
});

describe("summarise", () => {
  it("has no average without reviews", () => {
    expect(summarise(new Map())).toEqual({ count: 0, average: null, distribution: [0, 0, 0, 0, 0] });
  });

  it("averages to one decimal place and lists counts from 5 stars down", () => {
    expect(summarise(new Map([[5, 2], [4, 1], [1, 1]]))).toEqual({ count: 4, average: 3.8, distribution: [2, 1, 0, 0, 1] });
  });
});
