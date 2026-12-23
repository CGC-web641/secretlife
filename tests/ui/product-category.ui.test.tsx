import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CategoriesManager, type CategoryActions } from "@/features/catalog-admin/components/CategoriesManager";
import { blankDraft, saveInputOf, type ProductDraft } from "@/features/catalog-admin/components/product-draft";
import { ProductForm } from "@/features/catalog-admin/components/ProductForm";
import type { AdminCategoryDto, CategoryType } from "@/shared/catalog";
import type { SaveProductInput } from "@/shared/schemas/catalog";

const category = (id: string, name: string, type: CategoryType = "occasion", visible = true): AdminCategoryDto => ({
  id, slug: id, name, type, description: "", intro: null, outro: null, seoTitle: null, seoDescription: null,
  imageUrl: null, featured: false, visible, sort: 0, productCount: 0,
});
const CATEGORIES = [
  category("weddings", "Weddings"), category("kitchen", "Kitchen Wall Art", "collection"), category("birthdays", "Birthdays"),
  category("baby", "Baby Wall Art", "collection"), category("easter", "Easter", "occasion", false),
];

function Form({ start = {} }: { start?: Partial<ProductDraft> }) {
  const [p, setP] = useState<ProductDraft>({ ...blankDraft(), name: "Sage Print", ...start });
  return <><output data-testid="saved">{JSON.stringify(saveInputOf(p))}</output><ProductForm p={p} set={setP} readOnly={false} err={() => undefined} categories={CATEGORIES} library={[]} options={{ sizes: [], colours: [], frameTypes: [], addOns: [], delivery: { feeCents: 0, freeThresholdCents: 0 } }} /></>;
}
/** What the form would send to the server now. */
const saved = () => JSON.parse(screen.getByTestId("saved").textContent ?? "null") as SaveProductInput;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const subcategories = () => within(screen.getByRole("group", { name: "Subcategories" })).getAllByRole("button").map((b) => b.textContent);
const WARNING = "isn't in any visible subcategory";

describe("product form: category and subcategory", () => {
  it("offers the chosen category's subcategories and lets a product be in several", () => {
    render(<Form />);
    expect(subcategories()).toEqual(["Weddings", "Birthdays", "Easter (hidden)"]);
    press("Weddings");
    press("Birthdays");
    press("Weddings");
    expect(saved().categoryIds).toEqual(["birthdays"]);
  });

  it("switching to Wall Art swaps the subcategories, drops the old ones and takes no photos", () => {
    render(<Form />);
    press("Weddings");
    press(/^Wall Art/);
    expect(subcategories()).toEqual(["Kitchen Wall Art", "Baby Wall Art"]);
    press("Kitchen Wall Art");
    expect(saved()).toMatchObject({ categoryIds: ["kitchen"], details: { kind: "wall_art", photoSlots: 0 } });
  });

  it("still lists a subcategory of the other category that an older product is in", () => {
    render(<Form start={{ categoryIds: ["kitchen"] }} />);
    expect(subcategories()).toContain("Kitchen Wall Art (Wall Art)");
  });

  it("warns until an active product is in a subcategory customers can see", () => {
    render(<Form start={{ status: "active" }} />);
    const warned = () => screen.queryByText(new RegExp(WARNING)) !== null;
    expect(warned()).toBe(true);
    press("Easter (hidden)");
    expect(warned()).toBe(true);
    press("Weddings");
    expect(warned()).toBe(false);
  });

  it("doesn't warn about drafts", () => {
    render(<Form />);
    expect(screen.queryByText(new RegExp(WARNING))).toBeNull();
  });
});

describe("product form: stock", () => {
  it("sends the quantity and the sold-out label separately, for wall art only", async () => {
    const user = userEvent.setup();
    render(<Form />);
    expect(screen.queryByLabelText("Quantity available")).toBeNull();
    press(/^Wall Art/);
    expect(saved().details).toMatchObject({ stockQuantity: null, soldOut: false });
    await user.type(screen.getByLabelText("Quantity available"), "12");
    await user.selectOptions(screen.getByLabelText("Availability"), "Sold out");
    expect(saved().details).toMatchObject({ stockQuantity: 12, soldOut: true });
    press(/^Occasion/);
    expect(saved().details).not.toHaveProperty("stockQuantity");
  });
});

describe("Categories page", () => {
  const actions = () => {
    const ok = () => vi.fn(async () => ({ ok: true as const, data: undefined }));
    const saved = { ok: true as const, data: { id: "new", slug: "new", redirectedFrom: null } };
    return { create: vi.fn(async () => saved), update: vi.fn(async () => saved), reorder: ok(), setVisibility: ok(), setFeatured: ok(), remove: ok() } satisfies CategoryActions;
  };

  it("lists each main category's subcategories and adds a new one to the right one", async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<CategoriesManager categories={CATEGORIES} library={[]} canEdit actions={a} />);
    const names = (region: string) => within(screen.getByRole("region", { name: region })).getAllByRole("button", { name: /^Edit/ }).map((b) => b.getAttribute("aria-label"));
    expect(names("Occasion")).toEqual(["Edit Weddings", "Edit Birthdays", "Edit Easter"]);
    expect(names("Wall Art")).toEqual(["Edit Kitchen Wall Art", "Edit Baby Wall Art"]);

    await user.click(screen.getByRole("button", { name: "Add Wall Art subcategory" }));
    await user.type(screen.getByLabelText("Name"), "Living Room Wall Art");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(a.create).toHaveBeenCalledWith(expect.objectContaining({ name: "Living Room Wall Art", slug: "living-room-wall-art", type: "collection" }));
  });

  it("moves a subcategory past its neighbour in the same table, keeping everything else in place", async () => {
    const a = actions();
    render(<CategoriesManager categories={CATEGORIES} library={[]} canEdit actions={a} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Move Baby Wall Art up" }));
    expect(a.reorder).toHaveBeenCalledWith({ ids: ["weddings", "baby", "birthdays", "kitchen", "easter"] });
  });
});
