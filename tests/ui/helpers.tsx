import { useEffect } from "react";
import { render, type RenderResult } from "@testing-library/react";
import { CartProvider, useCart, type CartLine } from "@/features/cart";
import { UploaderProvider, type Uploader, type UploadTarget } from "@/features/uploads";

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

/**
 * Stands in for storage: every file "uploads" at once and is verified. The real uploader is
 * covered against a mocked network in photo-dropzone.ui.test.tsx.
 */
export function fakeUploader(): Uploader & { readonly files: string[]; readonly targets: UploadTarget[] } {
  const files: string[] = [];
  const targets: UploadTarget[] = [];
  return {
    files,
    targets,
    async upload(file, target, onProgress) {
      files.push(file.name);
      targets.push(target);
      onProgress(1);
      return { uploadId: `00000000-0000-4000-8000-${String(files.length).padStart(12, "0")}`, lowResolution: false };
    },
  };
}

export function renderWithCart(ui: React.ReactNode, seed: CartLine[] = [], uploader: Uploader = fakeUploader()): RenderResult {
  return render(
    <UploaderProvider uploader={uploader}>
      <CartProvider>
        {ui}
        <CartProbe />
        <CartSeed lines={seed} />
      </CartProvider>
    </UploaderProvider>,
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
    frameTypeId: null, frameTypeName: null,
    sizePriceCents: 349_000, colourSurchargeCents: 0, frameTypeCents: 0, discountPct: null, qty: 1, photoSlots: 1, textFields: [], photos: [{ name: "a.jpg", url: "blob:test/a", uploadId: "11111111-1111-4111-8111-111111111111", lowResolution: false }], personalisation: {},
    ...overrides,
  };
}
