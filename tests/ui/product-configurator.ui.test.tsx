import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ProductConfigurator } from "@/features/configurator";
import { formatLkr } from "@/shared/format";
import { salePriceCents } from "@/shared/pricing-display";
import { productDto as product } from "./catalog-fixtures";
import { cartLines, fakeUploader, imageFile, renderWithCart } from "./helpers";

const rs = (rupees: number): string => formatLkr(rupees * 100);

const priceLine = () => screen.getByRole("button", { name: /^Add to cart/ });

describe("ProductConfigurator", () => {
  it("updates the price when another size is chosen", async () => {
    const user = userEvent.setup();
    renderWithCart(<ProductConfigurator product={product("classic-photo-frame")} />);
    expect(priceLine().textContent).toBe(`Add to cart · ${rs(2490)}`);

    await user.click(screen.getByRole("radio", { name: /A4/ }));

    expect(screen.getByRole("radio", { name: /A4/ }).getAttribute("aria-checked")).toBe("true");
    expect(priceLine().textContent).toBe(`Add to cart · ${rs(3490)}`);
    expect(screen.getByText(/Frame size:/).textContent).toContain("A4 · 8.3 × 11.7 in");
  });

  it("adds the frame colour surcharge to the price", async () => {
    const user = userEvent.setup();
    renderWithCart(<ProductConfigurator product={product("classic-photo-frame")} />);

    await user.click(screen.getByRole("radio", { name: `Antique Gold, plus ${rs(600)}` }));

    expect(priceLine().textContent).toBe(`Add to cart · ${rs(2490 + 600)}`);
    expect(screen.getByText(/Frame colour:/).textContent).toContain(`Antique Gold (+${rs(600)})`);
  });

  it("applies the product discount to size and colour together", async () => {
    const user = userEvent.setup();
    const p = product("four-photo-collage-frame"); // 15% off, defaults to Medium 5490 in Matte Black
    renderWithCart(<ProductConfigurator product={p} />);

    expect(priceLine().textContent).toBe(`Add to cart · ${formatLkr(salePriceCents(549_000, 15))}`);
    await user.click(screen.getByRole("radio", { name: `Natural Oak, plus ${rs(300)}` }));
    expect(priceLine().textContent).toBe(`Add to cart · ${formatLkr(salePriceCents(549_000 + 30_000, 15))}`);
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

  it("replaces Add to cart with an unavailable notice when no size is active", () => {
    renderWithCart(<ProductConfigurator product={{ ...product("classic-photo-frame"), sizes: [], available: false }} />);

    expect(screen.queryByRole("button", { name: /^Add to cart/ })).toBeNull();
    expect(screen.getByText("Currently unavailable").getAttribute("role")).toBe("status");
  });

  it("shows no upload slots for wall art", () => {
    renderWithCart(<ProductConfigurator product={product("sage-botanical-print")} />);
    expect(screen.queryAllByLabelText(/^Upload photo/)).toHaveLength(0);
  });

  it("adds a cart line with the chosen size, colour, quantity and photos", async () => {
    const user = userEvent.setup();
    const p = product("classic-photo-frame");
    const uploader = fakeUploader();
    const { container } = renderWithCart(<ProductConfigurator product={p} />, [], uploader);

    await user.click(screen.getByRole("radio", { name: /Medium/ }));
    await user.click(screen.getByRole("radio", { name: `Natural Oak, plus ${rs(300)}` }));
    await user.upload(screen.getByLabelText("Upload photo 1"), imageFile("us.jpg"));
    await screen.findByRole("img", { name: "Photo 1: us.jpg" });
    // The server checks the photo against the chosen print size.
    expect(uploader.targets).toEqual([{ purpose: "photo", owner: { type: "cart" }, printSize: { widthIn: 12, heightIn: 16 } }]);
    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    await user.click(priceLine());

    const lines = cartLines(container);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      slug: "classic-photo-frame",
      sizeLabel: "Medium · 12 × 16 in",
      colourName: "Natural Oak",
      productId: p.id,
      sizeId: p.sizes.find((x) => x.label === "Medium")?.id,
      colourId: p.colours.find((x) => x.name === "Natural Oak")?.id,
      sizePriceCents: 5490 * 100,
      colourSurchargeCents: 300 * 100,
      discountPct: null,
      qty: 2,
      photoSlots: 1,
      photos: [{ name: "us.jpg", uploadId: expect.any(String), lowResolution: false }],
    });
    // The form resets for the next frame.
    expect(screen.getByLabelText("Upload photo 1")).toBeTruthy();
    expect(priceLine().textContent).toBe(`Add to cart · ${rs(5490 + 300)}`);
  });

  it("stops the quantity at 10, the most one order line can have", async () => {
    const user = userEvent.setup();
    renderWithCart(<ProductConfigurator product={product("classic-photo-frame")} />);
    const more = screen.getByRole("button", { name: "Increase quantity" });
    for (let i = 0; i < 12; i++) await user.click(more);
    expect(screen.getByLabelText("Quantity 10")).toBeTruthy();
    expect(more.hasAttribute("disabled")).toBe(true);
  });


  it("labels wall art in stock with its quantity, and frames with nothing", () => {
    const { unmount } = renderWithCart(<ProductConfigurator product={{ ...product("sage-botanical-print"), stock: { soldOut: false, quantity: 5 } }} />);
    expect(screen.getByText("In stock").parentElement?.textContent).toBe("In stock · 5 available");
    unmount();
    renderWithCart(<ProductConfigurator product={product("classic-photo-frame")} />);
    expect(screen.queryByText("In stock")).toBeNull();
  });

  it("stops the quantity at what is left", async () => {
    const user = userEvent.setup();
    renderWithCart(<ProductConfigurator product={{ ...product("sage-botanical-print"), stock: { soldOut: false, quantity: 2 } }} />);
    const more = screen.getByRole("button", { name: "Increase quantity" });
    for (let i = 0; i < 3; i++) await user.click(more);
    expect(screen.getByLabelText("Quantity 2")).toBeTruthy();
    expect(more.hasAttribute("disabled")).toBe(true);
  });

  it("shows only the label when there is no quantity", () => {
    const quantity = null;
    renderWithCart(<ProductConfigurator product={{ ...product("sage-botanical-print"), stock: { soldOut: false, quantity } }} />);
    expect(screen.getByText("In stock").parentElement?.textContent).toBe("In stock");
  });

  it("lets a sold-out print into the cart and says it can't be checked out yet", async () => {
    const user = userEvent.setup();
    const { container } = renderWithCart(<ProductConfigurator product={{ ...product("sage-botanical-print"), stock: { soldOut: true, quantity: null } }} />);
    expect(screen.getByText("Sold out")).toBeTruthy();
    expect(screen.queryByText(/available/)).toBeNull();
    expect(screen.getByText(/can't check out with it/)).toBeTruthy();
    await user.click(priceLine());
    expect(cartLines(container)).toHaveLength(1);
  });
});
