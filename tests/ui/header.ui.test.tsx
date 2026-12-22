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

  it("lists only the categories it is given, between New Arrivals and Special Offers", () => {
    navigation.pathname = "/collections/birthday";
    // Wedding is hidden in the admin, so the layout never passes it.
    renderWithCart(<Header nav={storeNav([{ name: "Birthday", slug: "birthday", type: "occasion" }, { name: "Baby & Family", slug: "baby-family", type: "occasion" }])} />);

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

  it("lists Wall Art once, not its subcategories", () => {
    const nav = storeNav([{ name: "Kitchen Wall Art", slug: "kitchen-wall-art", type: "collection" }, { name: "Birthday", slug: "birthday", type: "occasion" }, { name: "Baby Wall Art", slug: "baby-wall-art", type: "collection" }]);
    expect(nav.map((n) => [n.label, n.href])).toEqual([
      ["New Arrivals", "/collections/new-arrivals"], ["Birthday", "/collections/birthday"], ["Wall Art", "/collections/wall-art"], ["Special Offers", "/collections/special-offers"],
    ]);
  });

  it("keeps only the fixed collections when no category is visible", () => {
    expect(storeNav([]).map((n) => n.label)).toEqual(["New Arrivals", "Special Offers"]);
  });
});
