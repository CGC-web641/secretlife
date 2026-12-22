// Server-safe (no "use client"): the store layout, a Server Component, builds the menu with this,
// and Header (a Client Component) only receives the result as a prop. A plain function exported
// from a "use client" module can't be called on the server, and `next build` fails if it is.

import type { CategoryDto } from "@/shared/catalog";

export interface NavLink {
  readonly label: string;
  readonly href: string;
  /** Special Offers stands out in the menu. */
  readonly highlight?: boolean;
}

/** The home page sections the menu scrolls to (their element ids). */
export const HOME_SECTIONS = { newArrivals: "new-arrivals", occasions: "occasions", wallArt: "wall-art", offers: "special-offers" } as const;

/** What the home page shows right now: a section appears only while it has something in it. */
export interface HomeSections {
  readonly categories: readonly Pick<CategoryDto, "type">[];
  readonly hasNewArrivals: boolean;
  readonly hasOffer: boolean;
}

/**
 * The main menu: four fixed links to the home page's sections, never one per category. A section
 * the home page hides (no new products, no visible occasion, no live discount) would leave its
 * anchor pointing nowhere, so that link goes to the matching collection page instead.
 */
export function storeNav({ categories, hasNewArrivals, hasOffer }: HomeSections): NavLink[] {
  const to = (shown: boolean, section: string, fallback: string) => (shown ? `/#${section}` : fallback);
  return [
    { label: "New Arrivals", href: to(hasNewArrivals, HOME_SECTIONS.newArrivals, "/collections/new-arrivals") },
    { label: "Occasion", href: to(categories.some((c) => c.type === "occasion"), HOME_SECTIONS.occasions, "/collections/personalised") },
    { label: "Wall Art", href: to(categories.some((c) => c.type === "collection"), HOME_SECTIONS.wallArt, "/collections/wall-art") },
    { label: "Special Offers", href: to(hasOffer, HOME_SECTIONS.offers, "/collections/special-offers"), highlight: true },
  ];
}
