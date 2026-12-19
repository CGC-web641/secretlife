import { existsSync, readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BannerCarousel, BANNERS, type Banner } from "@/features/home";

const slide = (n: number): Banner => ({ alt: `Banner ${n}`, desktop: { src: `/banners/${n}.png`, width: 1200, height: 628 }, mobile: { src: `/banners/${n}-m.png`, width: 1080, height: 1350 } });

describe("home banner", () => {
  it("serves separate phone artwork, uncropped, and prioritises only the first slide", () => {
    const { container } = render(<BannerCarousel banners={[slide(1), slide(2)]} />);
    const pictures = [...container.querySelectorAll("picture")];
    expect(decodeURIComponent(pictures[0]?.querySelector("source")?.getAttribute("srcset") ?? "")).toContain("/banners/1.png");
    expect(decodeURIComponent(pictures[0]?.querySelector("img")?.getAttribute("srcset") ?? "")).toContain("/banners/1-m.png");
    expect(container.innerHTML).not.toContain("object-cover");
    const images = pictures.map((p) => p.querySelector("img"));
    expect(images.map((i) => i?.getAttribute("fetchpriority"))).toEqual(["high", null]);
    expect(images.map((i) => i?.getAttribute("loading"))).toEqual(["eager", "lazy"]);
  });

  it("changes slide with its buttons, and has none for a single banner", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<BannerCarousel banners={[slide(1), slide(2)]} />);
    await user.click(screen.getByRole("button", { name: "Show banner 2 of 2" }));
    expect(screen.getByRole("img").getAttribute("alt")).toBe("Banner 2");
    rerender(<BannerCarousel banners={[slide(1)]} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("declares each file's real size, with 4:5 phone artwork", () => {
    for (const art of BANNERS.flatMap((b) => [b.desktop, b.mobile])) {
      const path = `public${art.src}`;
      expect(existsSync(path)).toBe(true);
      const png = readFileSync(path);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([art.width, art.height]);
    }
    for (const { mobile } of BANNERS) expect(mobile.width / mobile.height).toBeCloseTo(4 / 5);
  });
});
