import { describe, expect, it } from "vitest";
import { isDistrict, SRI_LANKA_DISTRICTS } from "@/shared/districts";

describe("Sri Lanka districts", () => {
  it("lists all 25 districts once each", () => {
    expect(SRI_LANKA_DISTRICTS).toHaveLength(25);
    expect(new Set(SRI_LANKA_DISTRICTS).size).toBe(25);
  });

  it("recognises a district exactly as written", () => {
    expect(isDistrict("Nuwara Eliya")).toBe(true);
    expect(isDistrict("colombo")).toBe(false);
    expect(isDistrict("Western")).toBe(false);
  });
});
