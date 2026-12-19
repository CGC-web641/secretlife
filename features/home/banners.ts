/** One artwork file. Width and height are the file's own, so it is shown whole and reserves its space. */
export interface BannerArt {
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

export interface Banner {
  /** Says what the artwork says: its text is part of the picture. */
  readonly alt: string;
  readonly desktop: BannerArt;
  /** Phone artwork, 4:5. */
  readonly mobile: BannerArt;
}

/** The home page slides, in order. Add one here and the slide buttons appear. */
export const BANNERS: readonly Banner[] = [
  {
    // Live campaign confirmed by the owner (Dec 2026). Remove it when it ends.
    // TODO(client): supply final 4:5 phone artwork; this one is arranged from the desktop banner.
    alt: "Customised 2027 desk calendars, 10% off. Add your favourite photos. www.secretlife.lk",
    desktop: { src: "/banners/desk-calendars-2027.png", width: 1200, height: 628 },
    mobile: { src: "/banners/desk-calendars-2027-mobile.png", width: 1080, height: 1350 },
  },
];
