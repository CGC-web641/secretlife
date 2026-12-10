// Catalogue mock data for the UI. Replace with the catalog service later.
// Business: personalised photo frames (customer sends photos -> designer edits -> print -> frame -> deliver) + ready-made wall art.

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */
export type FrameSize = { id: string; label: string; dims: string; widthIn: number; heightIn: number; basePrice: number; active: boolean };
export type FrameColour = { id: string; name: string; hex: string; surcharge: number; active: boolean };
export type AddOn = { id: string; name: string; description: string; price: number; active: boolean };

export type TextField = "names" | "date" | "message" | "title";
export const TEXT_FIELD_SHORT: Record<TextField, string> = { names: "Names", date: "Date", message: "Message", title: "Title" };
export const TEXT_FIELD_LABELS: Record<TextField, string> = {
  names: "Name(s) to print",
  date: "Special date",
  message: "Short message / quote",
  title: "Title (e.g. Happy 25th)",
};

export type Category = {
  id: string;
  name: string;
  slug: string;
  type: "occasion" | "collection";
  description: string;
  image: string;
  visible: boolean;
  featured: boolean; // shown on the home page "Shop by Occasion" grid
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  kind: "personalised" | "wall-art";
  categoryIds: string[];
  images: string[];
  description: string;
  included: string[];
  sizePrices: { sizeId: string; price: number }[]; // available sizes with selling price
  colourIds: string[]; // available frame colours
  photoSlots: number; // how many photos the customer must upload (0 for wall art)
  textFields: TextField[]; // personalisation text the customer can enter
  discountPct?: number | undefined; // set => on special offer
  isNew: boolean;
  status: "active" | "draft";
  createdAt: string;
};

/* ------------------------------------------------------------------ */
/* Options                                                             */
/* ------------------------------------------------------------------ */
export const frameSizes: FrameSize[] = [
  { id: "s1", label: "Small", dims: "6 × 8 in", widthIn: 6, heightIn: 8, basePrice: 2490, active: true },
  { id: "s2", label: "A4", dims: "8.3 × 11.7 in", widthIn: 8.3, heightIn: 11.7, basePrice: 3490, active: true },
  { id: "s3", label: "Medium", dims: "12 × 16 in", widthIn: 12, heightIn: 16, basePrice: 5490, active: true },
  { id: "s4", label: "A3", dims: "11.7 × 16.5 in", widthIn: 11.7, heightIn: 16.5, basePrice: 5990, active: true },
  { id: "s5", label: "Large", dims: "16 × 20 in", widthIn: 16, heightIn: 20, basePrice: 7990, active: true },
  { id: "s6", label: "Statement", dims: "20 × 30 in", widthIn: 20, heightIn: 30, basePrice: 12490, active: true },
];

export const frameColours: FrameColour[] = [
  { id: "black", name: "Matte Black", hex: "#1d1d1d", surcharge: 0, active: true },
  { id: "white", name: "Soft White", hex: "#f3f1ec", surcharge: 0, active: true },
  { id: "oak", name: "Natural Oak", hex: "#c49a6c", surcharge: 300, active: true },
  { id: "walnut", name: "Walnut", hex: "#6b4a33", surcharge: 300, active: true },
  { id: "gold", name: "Antique Gold", hex: "#c8a24a", surcharge: 600, active: true },
];

export const addOns: AddOn[] = [
  { id: "giftwrap", name: "Gift wrapping", description: "Wrapped with a ribbon and a handwritten card", price: 450, active: true },
  { id: "express", name: "Express design", description: "Proof within 6 hours (normally 24 hours)", price: 750, active: true },
  { id: "mount", name: "Wall-mount kit", description: "Hooks and nails included", price: 250, active: true },
];

/* ------------------------------------------------------------------ */
/* Catalogue                                                           */
/* ------------------------------------------------------------------ */
export const categories: Category[] = [
  { id: "c1", name: "Birthday", slug: "birthday", type: "occasion", description: "Personalised birthday frames for every age.", image: "/placeholders/f-birthday-white.svg", visible: true, featured: true },
  { id: "c2", name: "Anniversary", slug: "anniversary", type: "occasion", description: "Celebrate your love story, framed forever.", image: "/placeholders/f-couple-oak.svg", visible: true, featured: true },
  { id: "c3", name: "Graduation", slug: "graduation", type: "occasion", description: "Honour every achievement.", image: "/placeholders/f-graduate-black.svg", visible: true, featured: true },
  { id: "c4", name: "Wedding", slug: "wedding", type: "occasion", description: "Your big day, beautifully preserved.", image: "/placeholders/f-wedding-white.svg", visible: true, featured: true },
  { id: "c5", name: "Baby & Family", slug: "baby-family", type: "occasion", description: "Little moments that matter most.", image: "/placeholders/f-baby-oak.svg", visible: true, featured: true },
  { id: "c6", name: "Wall Art", slug: "wall-art", type: "collection", description: "Ready-made prints to style your walls.", image: "/placeholders/a-abstract-oak.svg", visible: true, featured: true },
  { id: "c7", name: "For Someone Special", slug: "someone-special", type: "occasion", description: "Gifts that say what words can't.", image: "/placeholders/f-names-black.svg", visible: false, featured: false },
];

const sp = (...ids: string[]) => ids.map((id) => ({ sizeId: id, price: frameSizes.find((s) => s.id === id)!.basePrice }));

export const products: Product[] = [
  { id: "p1", slug: "classic-photo-frame", name: "Classic Personalised Photo Frame", kind: "personalised", categoryIds: ["c1", "c2", "c3", "c5"],
    images: ["/placeholders/f-couple-oak.svg", "/placeholders/f-couple-black.svg", "/placeholders/f-family-white.svg"],
    description: "Send us your favourite photo and our designers will retouch, colour-correct and print it on premium matte paper, finished in a frame of your choice. You'll get a digital proof to approve before we print.",
    included: ["Professional photo retouching", "Premium 230gsm matte print", "Wooden frame with acrylic glass", "Free digital proof before printing"],
    sizePrices: sp("s1", "s2", "s3", "s5"), colourIds: ["black", "white", "oak", "walnut", "gold"], photoSlots: 1, textFields: ["title", "date"], isNew: true, status: "active", createdAt: "2026-12-01" },
  { id: "p2", slug: "birthday-memory-frame", name: "Birthday Memory Frame", kind: "personalised", categoryIds: ["c1"],
    images: ["/placeholders/f-birthday-white.svg", "/placeholders/f-birthday-gold.svg"],
    description: "A playful birthday design with the name, age and date printed alongside your photo. Perfect for milestone birthdays.",
    included: ["Custom birthday layout", "Name, age and date printed", "Free digital proof"],
    sizePrices: sp("s2", "s3", "s4"), colourIds: ["white", "gold", "black"], photoSlots: 1, textFields: ["names", "title", "date"], discountPct: 10, isNew: true, status: "active", createdAt: "2026-11-29" },
  { id: "p3", slug: "anniversary-names-frame", name: "Anniversary Names & Date Print", kind: "personalised", categoryIds: ["c2", "c4", "c7"],
    images: ["/placeholders/f-names-black.svg", "/placeholders/f-anniversary-walnut.svg"],
    description: "An elegant typographic print with your names, your special date and a short message — with an optional photo.",
    included: ["Elegant typography design", "Optional photo", "Free digital proof"],
    sizePrices: sp("s2", "s3", "s5"), colourIds: ["black", "walnut", "gold"], photoSlots: 1, textFields: ["names", "date", "message"], discountPct: 20, isNew: false, status: "active", createdAt: "2026-10-10" },
  { id: "p4", slug: "graduation-frame", name: "Graduation Achievement Frame", kind: "personalised", categoryIds: ["c3"],
    images: ["/placeholders/f-graduate-black.svg", "/placeholders/f-graduate-walnut.svg"],
    description: "Celebrate the big achievement with a graduation portrait, the graduate's name, degree and university printed beneath.",
    included: ["Portrait retouching", "Name, degree and year printed", "Free digital proof"],
    sizePrices: sp("s2", "s3", "s4", "s5"), colourIds: ["black", "walnut", "gold"], photoSlots: 1, textFields: ["names", "title", "date"], isNew: true, status: "active", createdAt: "2026-11-25" },
  { id: "p5", slug: "four-photo-collage-frame", name: "Four-Photo Collage Frame", kind: "personalised", categoryIds: ["c1", "c2", "c5"],
    images: ["/placeholders/f-collage-oak.svg", "/placeholders/f-family-white.svg"],
    description: "Tell the whole story — four of your photos arranged in a clean collage layout with an optional caption.",
    included: ["Collage layout by our designer", "Up to 4 photos", "Free digital proof"],
    sizePrices: sp("s3", "s4", "s5", "s6"), colourIds: ["oak", "white", "black"], photoSlots: 4, textFields: ["title"], discountPct: 15, isNew: false, status: "active", createdAt: "2026-09-18" },
  { id: "p6", slug: "wedding-day-frame", name: "Wedding Day Frame", kind: "personalised", categoryIds: ["c4"],
    images: ["/placeholders/f-wedding-white.svg", "/placeholders/f-wedding-gold.svg"],
    description: "A timeless frame for your wedding portrait, finished with your names and wedding date.",
    included: ["Fine-art retouching", "Names and date printed", "Free digital proof"],
    sizePrices: sp("s3", "s5", "s6"), colourIds: ["white", "gold", "walnut"], photoSlots: 1, textFields: ["names", "date"], isNew: true, status: "active", createdAt: "2026-11-30" },
  { id: "p7", slug: "baby-milestone-frame", name: "Baby Milestone Frame", kind: "personalised", categoryIds: ["c5"],
    images: ["/placeholders/f-baby-oak.svg", "/placeholders/f-family-white.svg"],
    description: "Capture your little one's first moments with their name, birth date and weight printed beside the photo.",
    included: ["Soft pastel layout", "Name, date and weight printed", "Free digital proof"],
    sizePrices: sp("s1", "s2", "s3"), colourIds: ["white", "oak"], photoSlots: 2, textFields: ["names", "date", "message"], isNew: false, status: "active", createdAt: "2026-08-20" },
  { id: "p8", slug: "sage-botanical-print", name: "Sage Botanical Wall Art", kind: "wall-art", categoryIds: ["c6"],
    images: ["/placeholders/a-botanical-oak.svg", "/placeholders/a-botanical-white.svg"],
    description: "A calm botanical line print in sage tones, ready to hang. Great for living rooms and bedrooms.",
    included: ["Museum-grade print", "Framed and ready to hang"],
    sizePrices: sp("s2", "s3", "s5"), colourIds: ["oak", "white", "black"], photoSlots: 0, textFields: [], isNew: true, status: "active", createdAt: "2026-12-02" },
  { id: "p9", slug: "terracotta-arch-print", name: "Terracotta Arch Wall Art", kind: "wall-art", categoryIds: ["c6"],
    images: ["/placeholders/a-abstract-oak.svg", "/placeholders/a-abstract-black.svg"],
    description: "Warm mid-century shapes in terracotta and blush. Pairs beautifully with the Sage Botanical print.",
    included: ["Museum-grade print", "Framed and ready to hang"],
    sizePrices: sp("s2", "s3", "s5", "s6"), colourIds: ["oak", "black"], photoSlots: 0, textFields: [], discountPct: 25, isNew: false, status: "active", createdAt: "2026-10-05" },
  { id: "p10", slug: "ella-sunset-print", name: "Ella Sunset Wall Art", kind: "wall-art", categoryIds: ["c6"],
    images: ["/placeholders/a-landscape-walnut.svg", "/placeholders/a-landscape-black.svg"],
    description: "Golden-hour hills inspired by Ella. A warm, minimal landscape for any room.",
    included: ["Museum-grade print", "Framed and ready to hang"],
    sizePrices: sp("s3", "s5", "s6"), colourIds: ["walnut", "black"], photoSlots: 0, textFields: [], isNew: true, status: "draft", createdAt: "2026-12-03" },
  { id: "p11", slug: "golden-hour-abstract-print", name: "Golden Hour Abstract Wall Art", kind: "wall-art", categoryIds: ["c6"],
    images: ["/placeholders/a-abstract-black.svg", "/placeholders/a-landscape-black.svg"],
    description: "A bold, warm abstract in terracotta and blush with a matte black frame — a modern statement for any room.",
    included: ["Museum-grade print", "Framed and ready to hang"],
    sizePrices: sp("s3", "s5", "s6"), colourIds: ["black", "oak"], photoSlots: 0, textFields: [], isNew: true, status: "active", createdAt: "2026-11-27" },
];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
export const sizeById = (id: string) => frameSizes.find((s) => s.id === id);
export const colourById = (id: string) => frameColours.find((c) => c.id === id);
export const getProduct = (slug: string) => products.find((p) => p.slug === slug && p.status === "active");
export const getCategory = (slug: string) => categories.find((c) => c.slug === slug && c.visible);
export const activeProducts = () => products.filter((p) => p.status === "active");
export const fromPrice = (p: Product) => Math.min(...p.sizePrices.map((s) => s.price));
export const salePrice = (price: number, p: Product) => (p.discountPct ? Math.round(price * (1 - p.discountPct / 100)) : price);
export const newArrivals = () => activeProducts().filter((p) => p.isNew).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const specialOffers = () => activeProducts().filter((p) => p.discountPct);
export const relatedProducts = (p: Product, n = 4) => {
  const same = activeProducts().filter((x) => x.id !== p.id && x.categoryIds.some((c) => p.categoryIds.includes(c)));
  const others = activeProducts().filter((x) => x.id !== p.id && !same.includes(x));
  return [...same, ...others].slice(0, n);
};
