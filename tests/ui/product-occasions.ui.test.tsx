import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ProductOccasions } from "@/features/catalog-admin/components/ProductOccasions";
import type { AdminCategoryDto } from "@/shared/catalog";

const category = (id: string, name: string, visible = true): AdminCategoryDto => ({
  id, slug: id, name, type: "occasion", description: "", intro: null, outro: null, seoTitle: null, seoDescription: null,
  imageUrl: null, featured: false, visible, sort: 0, productCount: 0,
});

function Form({ active }: { active: boolean }) {
  const [ids, setIds] = useState<string[]>([]);
  return <ProductOccasions categories={[category("weddings", "Weddings"), category("birthdays", "Birthdays"), category("easter", "Easter", false)]} selected={ids} active={active} onChange={setIds} error={undefined} />;
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("ProductOccasions", () => {
  it("puts a product in several occasions and takes it out again", () => {
    render(<Form active={false} />);
    press("Weddings");
    press("Birthdays");
    press("Weddings");
    expect(screen.getByRole("button", { name: "Weddings" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Birthdays" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("warns until an active product is in an occasion customers can see", () => {
    render(<Form active />);
    expect(screen.getByRole("status").textContent).toContain("isn't in any visible occasion");
    press("Easter (hidden)");
    expect(screen.getByRole("status").textContent).toContain("isn't in any visible occasion");
    press("Weddings");
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("doesn't warn about drafts", () => {
    render(<Form active={false} />);
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
