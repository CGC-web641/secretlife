// Mock data for the UI. Replace with a real database / API later.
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

export type OrderStage = "new" | "designing" | "proof_sent" | "production" | "shipped";
export const STAGES: { id: OrderStage; label: string; short: string; hint: string }[] = [
  { id: "new", label: "New · Photos received", short: "New", hint: "Payment confirmed and photos uploaded. Ready to design." },
  { id: "designing", label: "In design", short: "Designing", hint: "Designer is editing the photos." },
  { id: "proof_sent", label: "Awaiting approval", short: "Proof sent", hint: "Digital proof sent to the customer." },
  { id: "production", label: "Printing & framing", short: "Production", hint: "Approved. Printing and framing." },
  { id: "shipped", label: "Shipped", short: "Shipped", hint: "Handed over to the courier." },
];

export type OrderItem = {
  productId: string;
  name: string;
  image: string;
  sizeLabel: string;
  colour: string;
  qty: number;
  price: number;
  photos: string[]; // customer uploads
  personalisation: Partial<Record<TextField, string>>;
  instructions?: string;
};

export type Order = {
  id: string;
  number: string;
  createdAt: string;
  neededBy?: string; // occasion date the customer needs it by
  occasion?: string;
  stage: OrderStage;
  payment: "Cash on Delivery" | "Card" | "Bank Transfer";
  customer: { name: string; email: string; phone: string; whatsapp?: boolean };
  shipping: { address: string; apartment?: string; city: string; district: string; postalCode?: string };
  items: OrderItem[];
  addOns: string[];
  giftMessage?: string;
  shippingFee: number;
  proof?: { image: string; sentAt: string; revisions: number; customerNote?: string };
  shipment?: { courier: string; tracking: string; shippedAt: string };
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
/* Orders                                                              */
/* ------------------------------------------------------------------ */
export const orders: Order[] = [
  { id: "o1", number: "SL2051", createdAt: "2026-12-06T08:42:00", neededBy: "2026-12-10", occasion: "Anniversary", stage: "new", payment: "Card",
    customer: { name: "Nethmi Perera", email: "nethmi.p@example.com", phone: "077 123 4567", whatsapp: true },
    shipping: { address: "45/2, Temple Road", city: "Nugegoda", district: "Colombo", postalCode: "10250" },
    items: [{ productId: "p3", name: "Anniversary Names & Date Print", image: "/placeholders/f-names-black.svg", sizeLabel: "Medium · 12 × 16 in", colour: "Walnut", qty: 1, price: 4630,
      photos: ["/placeholders/cust-1.svg"], personalisation: { names: "Nethmi & Kasun", date: "12 June 2021", message: "Five years, a lifetime to go" }, instructions: "Please make the background a little warmer." }],
    addOns: ["Gift wrapping"], giftMessage: "Happy 5th anniversary my love ♥", shippingFee: 400 },
  { id: "o2", number: "SL2050", createdAt: "2026-12-05T19:10:00", neededBy: "2026-12-08", occasion: "Birthday", stage: "new", payment: "Cash on Delivery",
    customer: { name: "Ishara Fernando", email: "ishara.f@example.com", phone: "071 987 6543", whatsapp: true },
    shipping: { address: "12, Lake Drive", apartment: "Apt 3B", city: "Kandy", district: "Kandy", postalCode: "20000" },
    items: [{ productId: "p5", name: "Four-Photo Collage Frame", image: "/placeholders/f-collage-oak.svg", sizeLabel: "Large · 16 × 20 in", colour: "Natural Oak", qty: 1, price: 7047,
      photos: ["/placeholders/cust-2.svg", "/placeholders/cust-4.svg", "/placeholders/cust-7.svg", "/placeholders/cust-5.svg"], personalisation: { title: "Amma's 60th ♥" } }],
    addOns: ["Express design"], shippingFee: 400 },
  { id: "o3", number: "SL2049", createdAt: "2026-12-05T11:30:00", neededBy: "2026-12-14", occasion: "Graduation", stage: "designing", payment: "Bank Transfer",
    customer: { name: "Dilini Jayasuriya", email: "dilini.j@example.com", phone: "076 555 1212" },
    shipping: { address: "No. 8, Galle Road", city: "Mount Lavinia", district: "Colombo" },
    items: [{ productId: "p4", name: "Graduation Achievement Frame", image: "/placeholders/f-graduate-black.svg", sizeLabel: "A3 · 11.7 × 16.5 in", colour: "Matte Black", qty: 1, price: 5990,
      photos: ["/placeholders/cust-3.svg"], personalisation: { names: "Sanduni Jayasuriya", title: "BSc (Hons) Computer Science — University of Moratuwa", date: "2026" } }],
    addOns: [], shippingFee: 400 },
  { id: "o4", number: "SL2048", createdAt: "2026-12-04T15:02:00", neededBy: "2026-12-12", occasion: "Birthday", stage: "proof_sent", payment: "Card",
    customer: { name: "Sachini Wickramasinghe", email: "sachini.w@example.com", phone: "070 222 3344", whatsapp: true },
    shipping: { address: "221, Main Street", city: "Negombo", district: "Gampaha", postalCode: "11500" },
    items: [{ productId: "p2", name: "Birthday Memory Frame", image: "/placeholders/f-birthday-white.svg", sizeLabel: "A4 · 8.3 × 11.7 in", colour: "Soft White", qty: 1, price: 3490,
      photos: ["/placeholders/cust-2.svg"], personalisation: { names: "Kavindu", title: "Happy 25th", date: "15 December 2026" } }],
    addOns: ["Gift wrapping"], shippingFee: 400,
    proof: { image: "/placeholders/proof-2.svg", sentAt: "2026-12-05T10:00:00", revisions: 0 } },
  { id: "o5", number: "SL2047", createdAt: "2026-12-03T09:20:00", neededBy: "2026-12-09", stage: "production", payment: "Card",
    customer: { name: "Tharushi Silva", email: "tharushi.s@example.com", phone: "072 444 9090" },
    shipping: { address: "3/1, Hill Street", city: "Galle", district: "Galle", postalCode: "80000" },
    items: [{ productId: "p1", name: "Classic Personalised Photo Frame", image: "/placeholders/f-couple-oak.svg", sizeLabel: "Medium · 12 × 16 in", colour: "Natural Oak", qty: 2, price: 5790,
      photos: ["/placeholders/cust-1.svg"], personalisation: { title: "Us", date: "2019" } },
      { productId: "p8", name: "Sage Botanical Wall Art", image: "/placeholders/a-botanical-oak.svg", sizeLabel: "A4 · 8.3 × 11.7 in", colour: "Natural Oak", qty: 1, price: 3790, photos: [], personalisation: {} }],
    addOns: ["Wall-mount kit"], shippingFee: 0,
    proof: { image: "/placeholders/proof-1.svg", sentAt: "2026-12-04T09:00:00", revisions: 1, customerNote: "Approved — love it!" } },
  { id: "o6", number: "SL2046", createdAt: "2026-12-01T14:22:00", stage: "shipped", payment: "Cash on Delivery",
    customer: { name: "Ravindu Bandara", email: "ravindu.b@example.com", phone: "075 333 8080" },
    shipping: { address: "18, Peradeniya Road", city: "Kandy", district: "Kandy", postalCode: "20000" },
    items: [{ productId: "p9", name: "Terracotta Arch Wall Art", image: "/placeholders/a-abstract-oak.svg", sizeLabel: "Medium · 12 × 16 in", colour: "Natural Oak", qty: 1, price: 4343, photos: [], personalisation: {} }],
    addOns: [], shippingFee: 400,
    shipment: { courier: "Koombiyo", tracking: "KB55120934", shippedAt: "2026-12-03T10:00:00" } },
];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
/** Non-breaking space keeps "Rs" on the same line as the amount. */
export const formatRs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
export const orderTotal = (o: Order) =>
  o.items.reduce((a, i) => a + i.price * i.qty, 0) + o.shippingFee + o.addOns.reduce((a, n) => a + (addOns.find((x) => x.name === n)?.price ?? 0), 0);
export const daysUntil = (iso?: string, from = "2026-12-06") => (iso ? Math.round((new Date(iso).getTime() - new Date(from).getTime()) / 86400000) : undefined);
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.secretlife.lk";
export const FREE_DELIVERY = 12000;
export const DELIVERY_FEE = 400;
