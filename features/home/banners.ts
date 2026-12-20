/** One picture. `priority` loading and sizes are the carousel's job. */
export interface Banner {
  /** Says what the artwork says: its text is part of the picture. */
  readonly alt: string;
  /** Wide picture, best at 1200 x 628 or the same shape. */
  readonly url: string;
  /** Upright 4:5 picture for phones; null crops the wide one. */
  readonly phoneUrl: string | null;
}

/** Shown until the owner adds banners in Settings → Home page. */
export const BANNERS: readonly Banner[] = [
  {
    // Live campaign confirmed by the owner (Dec 2026). Remove it when it ends.
    // TODO(client): supply final 4:5 phone artwork; this one is arranged from the desktop banner.
    alt: "Customised 2027 desk calendars, 10% off. Add your favourite photos. www.secretlife.lk",
    url: "/banners/desk-calendars-2027.png",
    phoneUrl: "/banners/desk-calendars-2027-mobile.png",
  },
];
