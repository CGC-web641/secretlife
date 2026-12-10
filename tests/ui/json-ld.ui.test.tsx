import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { JsonLd } from "@/components/ui/JsonLd";

const scripts = (container: HTMLElement) => container.querySelectorAll('script[type="application/ld+json"]');

describe("JsonLd", () => {
  it("renders one JSON-LD script holding the data", () => {
    const { container } = render(<JsonLd data={{ "@type": "Store", name: "Secret Life" }} />);

    expect(scripts(container)).toHaveLength(1);
    expect(JSON.parse(scripts(container)[0]?.textContent ?? "")).toEqual({ "@type": "Store", name: "Secret Life" });
  });

  it("cannot be broken out of by a hostile string in the server-rendered HTML", () => {
    const html = renderToStaticMarkup(<JsonLd data={{ description: "x</script><script>window.pwned=1</script>" }} />);

    expect(html.match(/<script/gi)).toHaveLength(1);
    expect(html.match(/<\/script/gi)).toHaveLength(1);
    expect(html.endsWith("</script>")).toBe(true);
  });
});
