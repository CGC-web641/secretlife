import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ProductConfigurator } from "@/features/configurator";
import { formatRs } from "@/lib/format";
import { products, type Product } from "@/features/catalog";
import { cartLines, imageFile, renderWithCart } from "./helpers";

function product(slug: string): Product {
  const p = products.find((x) => x.slug === slug);
  if (!p) throw new Error(`fixture product ${slug} missing`);
  return p;
}

const priceLine = () => screen.getByRole("button", { name: /^Add to cart/ });

describe("ProductConfigurator", () => {
  it("updates the price when another size is chosen", async () => {
    const user = userEvent.setup();
    renderWithCart(<ProductConfigurator product={product("classic-photo-frame")} />);
    expect(priceLine().textContent).toBe(`Add to cart · ${formatRs(2490)}`);

    await user.click(screen.getByRole("radio", { name: /A4/ }));

    expect(screen.getByRole("radio", { name: /A4/ }).getAttribute("aria-checked")).toBe("true");
    expect(priceLine().textContent).toBe(`Add to cart · ${formatRs(3490)}`);
    expect(screen.getByText(/Frame size:/).textContent).toContain("A4 · 8.3 × 11.7 in");
  });

  it("adds the frame colour surcharge to the price", async () => {
    const user = userEvent.setup();
    renderWithCart(<ProductConfigurator product={product("classic-photo-frame")} />);

    await user.click(screen.getByRole("radio", { name: `Antique Gold, plus ${formatRs(600)}` }));

    expect(priceLine().textContent).toBe(`Add to cart · ${formatRs(2490 + 600)}`);
    expect(screen.getByText(/Frame colour:/).textContent).toContain(`Antique Gold (+${formatRs(600)})`);
  });

  it("applies the product discount to size and colour together", async () => {
    const user = userEvent.setup();
    const p = product("four-photo-collage-frame"); // 15% off, defaults to Medium 5490 in Matte Black
    renderWithCart(<ProductConfigurator product={p} />);

    expect(priceLine().textContent).toBe(`Add to cart · ${formatRs(Math.round(5490 * 0.85))}`);
    await user.click(screen.getByRole("radio", { name: `Natural Oak, plus ${formatRs(300)}` }));
    expect(priceLine().textContent).toBe(`Add to cart · ${formatRs(Math.round((5490 + 300) * 0.85))}`);
  });

  it.each([
    ["classic-photo-frame", 1],
    ["baby-milestone-frame", 2],
    ["four-photo-collage-frame", 4],
  ])("shows one upload slot per photo slot (%s → %i)", (slug, slots) => {
    renderWithCart(<ProductConfigurator product={product(slug)} />);

    expect(screen.getAllByLabelText(/^Upload photo \d$/)).toHaveLength(slots);
    expect(screen.getByText(new RegExp(`^0/${slots} photo`))).toBeTruthy();
  });

  it("shows no upload slots for wall art", () => {
    renderWithCart(<ProductConfigurator product={product("sage-botanical-print")} />);
    expect(screen.queryAllByLabelText(/^Upload photo/)).toHaveLength(0);
  });

  it("adds a cart line with the chosen size, colour, quantity and photos", async () => {
    const user = userEvent.setup();
    const { container } = renderWithCart(<ProductConfigurator product={product("classic-photo-frame")} />);

    await user.click(screen.getByRole("radio", { name: /Medium/ }));
    await user.click(screen.getByRole("radio", { name: `Natural Oak, plus ${formatRs(300)}` }));
    await user.upload(screen.getByLabelText("Upload photo 1"), imageFile("us.jpg"));
    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    await user.click(priceLine());

    const lines = cartLines(container);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      slug: "classic-photo-frame",
      sizeLabel: "Medium · 12 × 16 in",
      colourName: "Natural Oak",
      unitPrice: 5490 + 300,
      qty: 2,
      photoSlots: 1,
      photos: [{ name: "us.jpg", size: 500_000 }],
    });
    // The form resets for the next frame.
    expect(screen.getByLabelText("Upload photo 1")).toBeTruthy();
    expect(priceLine().textContent).toBe(`Add to cart · ${formatRs(5490 + 300)}`);
  });
});
