import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ProductConfigurator } from "@/features/configurator";
import { formatLkr } from "@/shared/format";
import { salePriceCents } from "@/shared/pricing-display";
import { productDto as product } from "./catalog-fixtures";
import { cartLines, fakeUploader, imageFile, renderWithCart } from "./helpers";

const rs = (rupees: number): string => formatLkr(rupees * 100);

const priceLine = () => screen.getByRole("button", { name: /^Add to cart/ });

/** Classic frame (Small s1, A4 s2, Medium s3, Large s5) with Glass at Small and A4 only, and Teak at every size. */
function framed() {
  const p = product("classic-photo-frame");
  return {
    ...p,
    frameTypes: [
      { id: "ft-glass", name: "Glass", description: "Clear glass front", prices: [{ sizeId: "s1", priceCents: 50_000 }, { sizeId: "s2", priceCents: 80_000 }] },
      { id: "ft-teak", name: "Teak", description: "Solid teak moulding", prices: ["s1", "s2", "s3", "s5"].map((sizeId) => ({ sizeId, priceCents: sizeId === "s3" ? 150_000 : 100_000 })) },
    ],
  };
}
const frameType = (name: string, scope: Pick<typeof screen, "getByRole"> = screen) => scope.getByRole("radio", { name: new RegExp(`^${name}`) });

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

  it("adds one cart line per item, each with its own photos", async () => {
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
    const chosen = {
      slug: "classic-photo-frame", sizeLabel: "Medium · 12 × 16 in", colourName: "Natural Oak", productId: p.id,
      sizeId: p.sizes.find((x) => x.label === "Medium")?.id, colourId: p.colours.find((x) => x.name === "Natural Oak")?.id,
      sizePriceCents: 5490 * 100, colourSurchargeCents: 300 * 100, frameTypeId: null, frameTypeName: null, frameTypeCents: 0,
      discountPct: null, qty: 1, photoSlots: 1,
    };
    // The second item copies the first one's options, but not its photos.
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ ...chosen, photos: [{ name: "us.jpg", uploadId: expect.any(String), lowResolution: false }] });
    expect(lines[1]).toMatchObject({ ...chosen, photos: [null] });
    expect(new Set(lines.map((l) => l.key)).size).toBe(2);
    // The form resets for the next frame.
    expect(screen.getByLabelText("Quantity 1")).toBeTruthy();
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

  it("preselects the first frame type and adds its price", async () => {
    const user = userEvent.setup();
    renderWithCart(<ProductConfigurator product={framed()} />);

    expect(frameType("Glass").getAttribute("aria-checked")).toBe("true");
    expect(priceLine().textContent).toBe(`Add to cart · ${rs(2490 + 500)}`);
    // Each size shows its price with the cheapest frame type there.
    expect(screen.getByRole("radio", { name: /^Small/ }).textContent).toContain(rs(2490 + 500));

    await user.click(frameType("Teak"));

    expect(priceLine().textContent).toBe(`Add to cart · ${rs(2490 + 1000)}`);
    expect(screen.getByText(/Frame type:/).textContent).toContain(`Teak (+${rs(1000)})`);
  });

  it("offers only the frame types priced at the chosen size", async () => {
    const user = userEvent.setup();
    const p = framed();
    const { container } = renderWithCart(<ProductConfigurator product={p} />);

    await user.click(screen.getByRole("radio", { name: /^Medium/ }));

    expect(screen.queryByRole("radio", { name: /^Glass/ })).toBeNull();
    expect(frameType("Teak").getAttribute("aria-checked")).toBe("true");
    expect(priceLine().textContent).toBe(`Add to cart · ${rs(5490 + 1500)}`);
    await user.click(priceLine());
    expect(cartLines(container)[0]).toMatchObject({ frameTypeId: "ft-teak", frameTypeName: "Teak", frameTypeCents: 150_000, qty: 1 });
  });

  it("shows one panel per item, each with its own size, colour and frame type", async () => {
    const user = userEvent.setup();
    const { container } = renderWithCart(<ProductConfigurator product={framed()} />);

    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    const second = within(screen.getByRole("region", { name: /^Item 2/ }));
    expect(screen.getByRole("region", { name: /^Item 1/ })).toBeTruthy();
    await user.click(second.getByRole("radio", { name: /^A4/ }));
    await user.click(second.getByRole("radio", { name: `Antique Gold, plus ${rs(600)}` }));
    await user.click(frameType("Teak", second));

    expect(priceLine().textContent).toBe(`Add to cart · ${rs(2490 + 500 + 3490 + 600 + 1000)}`);
    await user.click(priceLine());
    const lines = cartLines(container);
    expect(lines.map((l) => [l.sizeLabel, l.colourName, l.frameTypeName, l.qty])).toEqual([
      ["Small · 6 × 8 in", "Matte Black", "Glass", 1],
      ["A4 · 8.3 × 11.7 in", "Antique Gold", "Teak", 1],
    ]);
  });

  it("keeps identical wall art items as one line with their count", async () => {
    const user = userEvent.setup();
    const { container } = renderWithCart(<ProductConfigurator product={product("sage-botanical-print")} />);

    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    await user.click(priceLine());

    const lines = cartLines(container);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.qty).toBe(3);
  });
});
