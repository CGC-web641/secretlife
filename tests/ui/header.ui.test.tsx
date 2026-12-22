import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Header } from "@/components/layout/Header";
import { storeNav } from "@/components/layout/store-nav";
import { navigation } from "../setup/navigation-mock";
import { renderWithCart } from "./helpers";

const header = () => screen.getByRole("banner");

describe("Header", () => {
  it.each(["/", "/products/classic-photo-frame"])("is solid and takes its own space at the top of %s", (pathname) => {
    navigation.pathname = pathname;
    renderWithCart(<Header />);

    const classes = header().className.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["sticky", "bg-paper"]));
    expect(classes.filter((c) => ["absolute", "fixed", "bg-transparent"].includes(c))).toEqual([]);
  });

  it("opens a search by product name, ready to type, and closes it with Esc", async () => {
    const user = userEvent.setup();
    renderWithCart(<Header />);
    const button = screen.getByRole("button", { name: "Search products" });
    await user.click(button);

    const input = screen.getByRole("searchbox", { name: "Search products by name" });
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute("name")).toBe("q");
    expect(input.closest("form")?.getAttribute("action")).toBe("/search");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("shows only New Arrivals, Occasion, Wall Art and Special Offers, linking to the home page sections", () => {
    const nav = storeNav({ categories: [{ type: "occasion" }, { type: "occasion" }, { type: "collection" }], hasNewArrivals: true, hasOffer: true });
    renderWithCart(<Header nav={nav} />);

    const main = screen.getByRole("navigation", { name: "Main" });
    const links = Array.from(main.querySelectorAll("a")).map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["New Arrivals", "/#new-arrivals"],
      ["Occasion", "/#occasions"],
      ["Wall Art", "/#wall-art"],
      ["Special Offers", "/#special-offers"],
    ]);
    expect(screen.getByRole("link", { name: "Special Offers" }).className).toContain("text-burgundy");
  });

  it("links to the collection page when the home page hides that section", () => {
    const nav = storeNav({ categories: [], hasNewArrivals: false, hasOffer: false });
    expect(nav.map((n) => [n.label, n.href])).toEqual([
      ["New Arrivals", "/collections/new-arrivals"],
      ["Occasion", "/collections/personalised"],
      ["Wall Art", "/collections/wall-art"],
      ["Special Offers", "/collections/special-offers"],
    ]);
  });
});
