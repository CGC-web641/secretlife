// Server-safe (no "use client"): the store layout, a Server Component, builds the menu with this,
// and Header (a Client Component) only receives the result as a prop. A plain function exported
// from a "use client" module can't be called on the server, and `next build` fails if it is.

import { CATEGORY_LABELS, type CategoryDto } from "@/shared/catalog";

export interface NavLink {
  readonly label: string;
  readonly href: string;
}

/** Special Offers stands out in the menu. */
export const OFFERS_PATH = "/collections/special-offers";

/**
 * The main menu: New Arrivals, then the occasions the owner made visible (in their order), Wall Art
 * as one link (its subcategories are on the home page) while it has a visible one, then Special
 * Offers. Built from the same visible-category list as the home page, so hiding an occasion in the
 * admin takes it out of the header too.
 */
export function storeNav(categories: readonly Pick<CategoryDto, "name" | "slug" | "type">[]): NavLink[] {
  return [
    { label: "New Arrivals", href: "/collections/new-arrivals" },
    ...categories.filter((c) => c.type === "occasion").map((c) => ({ label: c.name, href: `/collections/${c.slug}` })),
    ...(categories.some((c) => c.type === "collection") ? [{ label: CATEGORY_LABELS.collection, href: "/collections/wall-art" }] : []),
    { label: "Special Offers", href: OFFERS_PATH },
  ];
}
