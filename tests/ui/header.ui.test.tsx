import { act, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Header } from "@/components/layout/Header";
import { navigation } from "../setup/navigation-mock";
import { renderWithCart } from "./helpers";

const header = () => screen.getByRole("banner");

describe("Header", () => {
  it("is transparent over the hero at the top of the home page", () => {
    navigation.pathname = "/";
    renderWithCart(<Header />);

    expect(header().className).toContain("bg-transparent");
    expect(header().className).toContain("absolute");
  });

  it("turns solid once the home page is scrolled", () => {
    navigation.pathname = "/";
    renderWithCart(<Header />);

    act(() => {
      Object.defineProperty(window, "scrollY", { value: 200, configurable: true });
      window.dispatchEvent(new Event("scroll"));
    });

    expect(header().className).toContain("bg-white/95");
    expect(header().className).not.toContain("bg-transparent");
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("is solid and sticky from the top on a product page", () => {
    navigation.pathname = "/products/classic-photo-frame";
    renderWithCart(<Header />);

    expect(header().className).toContain("bg-white/95");
    expect(header().className).toContain("sticky");
    expect(header().className).not.toContain("bg-transparent");
  });
});
