import { existsSync, readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BannerCarousel, BANNERS, type Banner } from "@/features/home";

// jsdom has no AnimationEvent, so React listens for the prefixed name there. Browsers send `animationend`.
const ringFull = () => fireEvent(screen.getByTestId("slide-progress"), new Event("webkitAnimationEnd", { bubbles: true }));
const slide = (n: number): Banner => ({ alt: `Banner ${n}`, url: `/banners/${n}.png`, phoneUrl: `/banners/${n}-m.png` });
const shown = () => screen.getAllByRole("button", { name: /^Show banner/ }).findIndex((b) => b.getAttribute("aria-current") === "true") + 1;
const srcset = (el: Element | null | undefined) => decodeURIComponent(el?.getAttribute("srcset") ?? "");

describe("home banner", () => {
  it("serves separate phone artwork, and prioritises only the first slide", () => {
    const { container } = render(<BannerCarousel banners={[slide(1), { ...slide(2), phoneUrl: null }]} />);
    const pictures = [...container.querySelectorAll("picture")];
    expect(srcset(pictures[0]?.querySelector("source"))).toContain("/banners/1.png");
    expect(srcset(pictures[0]?.querySelector("img"))).toContain("/banners/1-m.png");
    expect(srcset(pictures[1]?.querySelector("img"))).toContain("/banners/2.png"); // No phone picture: the wide one.
    const images = pictures.map((p) => p.querySelector("img"));
    expect(images.map((i) => i?.getAttribute("fetchpriority"))).toEqual(["high", null]);
    expect(images.map((i) => i?.getAttribute("loading"))).toEqual(["eager", "lazy"]);
  });

  it("changes slide with its dots, and has no controls for a single banner", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<BannerCarousel banners={[slide(1), slide(2)]} />);
    await user.click(screen.getByRole("button", { name: "Show banner 2 of 2" }));
    expect(shown()).toBe(2);
    rerender(<BannerCarousel banners={[slide(1)]} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("moves on in order when the dot's ring is full, and starts again after the last", () => {
    render(<BannerCarousel banners={[slide(1), slide(2), slide(3)]} />);
    const order = [1, 2, 3].map(() => {
      ringFull();
      return shown();
    });
    expect(order).toEqual([2, 3, 1]);
  });

  it("can be paused and played (WCAG 2.2.2)", async () => {
    const user = userEvent.setup();
    render(<BannerCarousel banners={[slide(1), slide(2)]} />);
    await user.click(screen.getByRole("button", { name: "Pause the banners" }));
    expect(screen.getByTestId("slide-progress").style.animationPlayState).toBe("paused");
    await user.click(screen.getByRole("button", { name: "Play the banners" }));
    expect(screen.getByTestId("slide-progress").style.animationPlayState).toBe("");
  });

  it("can be swiped", () => {
    render(<BannerCarousel banners={[slide(1), slide(2), slide(3)]} />);
    const hero = screen.getByRole("region", { name: "Promotions" });
    const swipe = (from: number, to: number) => {
      fireEvent.touchStart(hero, { touches: [{ clientX: from }] });
      fireEvent.touchEnd(hero, { changedTouches: [{ clientX: to }] });
    };
    swipe(200, 100);
    expect(shown()).toBe(2);
    swipe(100, 200);
    expect(shown()).toBe(1);
    swipe(100, 110); // A tap that wobbled.
    expect(shown()).toBe(1);
  });

  it("has built-in artwork in the shapes the page shows", () => {
    const size = (src: string) => {
      const path = `public${src}`;
      expect(existsSync(path)).toBe(true);
      const png = readFileSync(path);
      return png.readUInt32BE(16) / png.readUInt32BE(20);
    };
    for (const { url, phoneUrl } of BANNERS) {
      expect(size(url)).toBeCloseTo(1200 / 628);
      expect(size(phoneUrl ?? "")).toBeCloseTo(4 / 5);
    }
  });
});
