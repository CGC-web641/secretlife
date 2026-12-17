import { describe, expect, it } from "vitest";
import { robotsFor } from "../robots";

const ORIGIN = "https://www.secretlife.lk";

describe("robotsFor", () => {
  it("in production allows the shop, disallows the private areas and names the sitemap", () => {
    const rules = robotsFor("production", ORIGIN);
    expect(rules.rules).toEqual([{ userAgent: "*", allow: "/", disallow: ["/admin", "/checkout", "/api/", "/order/", "/proof/", "/account", "/cart"] }]);
    expect(rules.sitemap).toBe("https://www.secretlife.lk/sitemap.xml");
  });

  it.each(["staging", "development", "test"] as const)("in %s disallows everything and offers no sitemap", (env) => {
    const rules = robotsFor(env, ORIGIN);
    expect(rules.rules).toEqual([{ userAgent: "*", disallow: "/" }]);
    expect(rules.sitemap).toBeUndefined();
  });
});
