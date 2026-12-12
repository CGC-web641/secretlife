import { useEffect } from "react";
import { render, type RenderResult } from "@testing-library/react";
import { CartProvider, useCart, type CartLine } from "@/features/cart";

/** Renders the cart state as JSON so tests can assert on what a component put in the cart. */
function CartProbe() {
  const { lines, setOpen } = useCart();
  return (
    <>
      <output data-testid="cart-lines">{JSON.stringify(lines)}</output>
      <button type="button" onClick={() => setOpen(true)}>probe: open cart</button>
    </>
  );
}

/** Seeds the cart once on mount. */
function CartSeed({ lines }: { lines: CartLine[] }) {
  const { replaceAll } = useCart();
  useEffect(() => {
    if (lines.length > 0) replaceAll(lines);
  }, [lines, replaceAll]);
  return null;
}

export function renderWithCart(ui: React.ReactNode, seed: CartLine[] = []): RenderResult {
  return render(
    <CartProvider>
      {ui}
      <CartProbe />
      <CartSeed lines={seed} />
    </CartProvider>,
  );
}

export function cartLines(container: HTMLElement): CartLine[] {
  const out = container.querySelector('[data-testid="cart-lines"]');
  return JSON.parse(out?.textContent ?? "[]") as CartLine[];
}

export function imageFile(name: string, bytes = 500_000, type = "image/jpeg"): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

export function line(overrides: Partial<CartLine> = {}): CartLine {
  return {
    key: "line-1", productId: "00000000-0000-4000-8000-000000000001", sizeId: "00000000-0000-4000-8000-000000000002", colourId: "00000000-0000-4000-8000-000000000003", slug: "classic-photo-frame", name: "Classic Personalised Photo Frame", image: "/placeholders/f-couple-oak.svg",
    kind: "personalised", sizeLabel: "A4 · 8.3 × 11.7 in", colourName: "Matte Black", colourHex: "#1d1d1d",
    sizePriceCents: 349_000, colourSurchargeCents: 0, discountPct: null, qty: 1, photoSlots: 1, textFields: [], photos: [{ name: "a.jpg", url: "blob:test/a", size: 500_000 }], personalisation: {},
    ...overrides,
  };
}
