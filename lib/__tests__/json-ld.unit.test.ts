import { describe, expect, it } from "vitest";
import { serializeJsonLd } from "@/lib/json-ld";

describe("serializeJsonLd", () => {
  it("escapes </script> so the data cannot close the script element", () => {
    const out = serializeJsonLd({ description: "nice</script><script>alert(1)</script>" });
    expect(out).not.toMatch(/<\/script/i);
    expect(out).not.toContain("<");
    expect(out).not.toContain(">");
  });

  it("escapes HTML comment openers and ampersands", () => {
    const out = serializeJsonLd({ name: "<!-- Tom & Jerry -->" });
    expect(out).not.toContain("<!--");
    expect(out).not.toContain("&");
  });

  it("escapes U+2028 and U+2029 line separators", () => {
    const out = serializeJsonLd({ text: "a\u2028b\u2029c" });
    expect(out).not.toMatch(/[\u2028\u2029]/);
    expect(out).toContain("\\u2028");
    expect(out).toContain("\\u2029");
  });

  it("still parses back to exactly the same data", () => {
    const data = { "@type": "Product", name: "</script><!-- & \u2028\u2029 >", offers: { price: 4190 } };
    expect(JSON.parse(serializeJsonLd(data))).toEqual(data);
  });

  it("refuses values that do not serialise to JSON", () => {
    expect(() => serializeJsonLd(undefined)).toThrow(TypeError);
  });
});
