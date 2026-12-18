import { act, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Header } from "@/components/layout/Header";
import { storeNav } from "@/components/layout/store-nav";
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

  it("lists only the categories it is given, between New Arrivals and Special Offers", () => {
    navigation.pathname = "/collections/birthday";
    // Wedding is hidden in the admin, so the layout never passes it.
    renderWithCart(<Header nav={storeNav([{ name: "Birthday", slug: "birthday" }, { name: "Baby & Family", slug: "baby-family" }])} />);

    const main = screen.getByRole("navigation", { name: "Main" });
    const links = Array.from(main.querySelectorAll("a")).map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["New Arrivals", "/collections/new-arrivals"],
      ["Birthday", "/collections/birthday"],
      ["Baby & Family", "/collections/baby-family"],
      ["Special Offers", "/collections/special-offers"],
    ]);
    expect(main.querySelector('[aria-current="page"]')?.textContent).toBe("Birthday");
    expect(screen.queryByText("Wedding")).toBeNull();
  });

  it("keeps only the fixed collections when no category is visible", () => {
    expect(storeNav([]).map((n) => n.label)).toEqual(["New Arrivals", "Special Offers"]);
  });
});
