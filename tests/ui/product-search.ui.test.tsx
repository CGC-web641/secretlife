import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ProductSearchFromUrl, searchByName } from "@/features/catalog";
import type { ProductCardDto } from "@/shared/catalog";
import { navigation } from "../setup/navigation-mock";

const card = (name: string): ProductCardDto => ({
  id: name, slug: name.toLowerCase().replaceAll(" ", "-"), name, kind: "personalised", images: [], photoSlots: 1, isNew: false,
  discountPct: null, fromPriceCents: 349_000, fromSaleCents: 349_000, soldOut: false, categoryIds: [], createdAt: "2026-12-01T00:00:00.000Z",
});
const PRODUCTS = ["Golden Hour Frame", "Graduation Keepsake", "Café Wall Print", "Wall Collage Frame"].map(card);
const names = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);

describe("searchByName", () => {
  it.each([
    ["", 4], ["   ", 4], ["FRAME", 2], ["frame gold", 1], ["cafe", 1], ["grad", 1], ["frame graduation", 0], ["(", 0],
  ])("finds %j in %i names", (query, count) => {
    expect(searchByName(PRODUCTS, query)).toHaveLength(count);
  });
});

describe("the search page", () => {
  it("lists every product until something is typed, then narrows by name", async () => {
    const user = userEvent.setup();
    render(<ProductSearchFromUrl products={PRODUCTS} />);
    expect(names()).toEqual(PRODUCTS.map((p) => p.name));

    await user.type(screen.getByRole("searchbox", { name: "Product name" }), "wall");
    expect(names()).toEqual(["Café Wall Print", "Wall Collage Frame"]);
    expect(screen.getByRole("status").textContent).toBe("2 products for “wall”");
  });

  it("starts from the URL's ?q= and offers everything again when nothing matches", async () => {
    navigation.search = "q=mirror";
    const user = userEvent.setup();
    render(<ProductSearchFromUrl products={PRODUCTS} />);
    expect(names()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Show all products" }));
    expect(names()).toHaveLength(4);
  });
});
