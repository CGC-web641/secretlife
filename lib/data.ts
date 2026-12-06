// Mock data for the UI. Replace with your database / API (e.g. Prisma + Postgres, Supabase, or Shopify Storefront API).

export type Size = "UK 6 - XS" | "UK 8 - S" | "UK 10 - M" | "UK 12 - L" | "UK 14 - XL" | "UK 16 - XXL";
export const ALL_SIZES: Size[] = ["UK 6 - XS", "UK 8 - S", "UK 10 - M", "UK 12 - L", "UK 14 - XL", "UK 16 - XXL"];

export type Category = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  visible: boolean;
  featured: boolean; // shown in "Shop the Collections" on the home page
  sizeGuideId: string;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  categoryId: string;
  price: number;
  compareAtPrice?: number; // set => product is on special offer
  images: string[];
  description: string;
  details: string[];
  modelNote?: string;
  stock: Partial<Record<Size, number>>;
  isNew: boolean;
  status: "active" | "draft";
  createdAt: string;
};

export type SizeGuide = {
  id: string;
  name: string;
  unit: "in" | "cm";
  columns: string[];
  rows: { size: string; values: string[] }[];
  note?: string;
};

export type OrderStatus = "confirmed" | "shipped";
export type Order = {
  id: string;
  number: string;
  createdAt: string;
  status: OrderStatus;
  payment: "Cash on Delivery" | "Card" | "Bank Transfer";
  customer: { name: string; email: string; phone: string };
  shipping: { address: string; apartment?: string; city: string; district: string; postalCode?: string };
  items: { productId: string; name: string; size: Size; qty: number; price: number; image: string }[];
  shippingFee: number;
  note?: string;
  shipment?: { courier: string; tracking: string; shippedAt: string };
};

export const categories: Category[] = [
  { id: "c1", name: "Dresses", slug: "dresses", description: "Effortless silhouettes for every occasion.", image: "/placeholders/p1.svg", visible: true, featured: true, sizeGuideId: "sg1" },
  { id: "c2", name: "Tops", slug: "tops", description: "Shirts, blouses and everyday tops.", image: "/placeholders/p2.svg", visible: true, featured: true, sizeGuideId: "sg2" },
  { id: "c3", name: "Skirts", slug: "skirts", description: "Midi, mini and maxi skirts.", image: "/placeholders/p3.svg", visible: true, featured: true, sizeGuideId: "sg3" },
  { id: "c4", name: "Sets", slug: "sets", description: "Coordinated two-piece sets.", image: "/placeholders/p4.svg", visible: true, featured: true, sizeGuideId: "sg1" },
  { id: "c5", name: "Pants", slug: "pants", description: "Tailored and relaxed trousers.", image: "/placeholders/p5.svg", visible: false, featured: false, sizeGuideId: "sg3" },
];

const s = (xs = 3, sm = 5, m = 6, l = 4, xl = 2, xxl = 1): Partial<Record<Size, number>> => ({
  "UK 6 - XS": xs, "UK 8 - S": sm, "UK 10 - M": m, "UK 12 - L": l, "UK 14 - XL": xl, "UK 16 - XXL": xxl,
});

export const products: Product[] = [
  { id: "p1", slug: "laced-lace-up-back-shirt", name: "Laced Lace-Up Back Shirt", categoryId: "c2", price: 3790, images: ["/placeholders/p2.svg", "/placeholders/p10.svg", "/placeholders/p8.svg"], description: "A crisp white shirt with a striking lace-up back detail, bringing a modern twist to a versatile wardrobe staple. Style it with denim for an easy daytime look or pair it with tailored pieces for a more polished finish.", details: ["100% cotton", "Lace-up back with tie", "Relaxed fit", "Hand wash cold"], modelNote: "Model is wearing UK 6", stock: s(), isNew: true, status: "active", createdAt: "2026-11-28" },
  { id: "p2", slug: "rosette-midi-dress", name: "Rosette Midi Dress", categoryId: "c1", price: 6490, images: ["/placeholders/p1.svg", "/placeholders/p9.svg", "/placeholders/p6.svg"], description: "A flowing midi dress with a soft rosette neckline and a cinched waist that moves beautifully.", details: ["Viscose blend", "Concealed back zip", "Fully lined", "Dry clean recommended"], modelNote: "Model is wearing UK 8", stock: s(2, 4, 5, 3, 1, 0), isNew: true, status: "active", createdAt: "2026-11-30" },
  { id: "p3", slug: "sage-pleated-skirt", name: "Sage Pleated Skirt", categoryId: "c3", price: 4290, compareAtPrice: 5390, images: ["/placeholders/p3.svg", "/placeholders/p11.svg"], description: "Knife pleats in a calming sage tone, finished with an elasticated back waist for comfort.", details: ["Polyester crepe", "Elastic back waist", "Midi length"], modelNote: "Model is wearing UK 6", stock: s(1, 3, 2, 2, 0, 0), isNew: false, status: "active", createdAt: "2026-10-12" },
  { id: "p4", slug: "secret-garden-co-ord-set", name: "Secret Garden Co-ord Set", categoryId: "c4", price: 7890, images: ["/placeholders/p4.svg", "/placeholders/p12.svg"], description: "A cropped button-up top with matching wide-leg trousers in a botanical print.", details: ["Linen blend", "Top + trousers", "Side pockets"], stock: s(), isNew: true, status: "active", createdAt: "2026-11-25" },
  { id: "p5", slug: "blush-wrap-dress", name: "Blush Wrap Dress", categoryId: "c1", price: 5590, compareAtPrice: 6990, images: ["/placeholders/p6.svg", "/placeholders/p14.svg"], description: "A true wrap dress in a soft blush hue with fluttered sleeves.", details: ["Chiffon", "Self-tie waist", "Lined bodice"], modelNote: "Model is wearing UK 8", stock: s(0, 2, 3, 1, 1, 0), isNew: false, status: "active", createdAt: "2026-09-20" },
  { id: "p6", slug: "ivory-puff-sleeve-blouse", name: "Ivory Puff Sleeve Blouse", categoryId: "c2", price: 3290, images: ["/placeholders/p10.svg", "/placeholders/p2.svg"], description: "Romantic puff sleeves and a sweetheart neckline in airy ivory cotton.", details: ["Cotton poplin", "Smocked back", "Regular fit"], stock: s(4, 4, 4, 3, 2, 1), isNew: true, status: "active", createdAt: "2026-11-29" },
  { id: "p7", slug: "midnight-satin-slip-skirt", name: "Midnight Satin Slip Skirt", categoryId: "c3", price: 3990, compareAtPrice: 4890, images: ["/placeholders/p7.svg", "/placeholders/p15.svg"], description: "A bias-cut satin slip skirt that drapes like a dream.", details: ["Satin", "Bias cut", "Elastic waist"], stock: s(2, 2, 3, 2, 1, 1), isNew: false, status: "active", createdAt: "2026-10-01" },
  { id: "p8", slug: "linen-shirt-dress", name: "Linen Shirt Dress", categoryId: "c1", price: 5990, images: ["/placeholders/p9.svg", "/placeholders/p1.svg"], description: "A breezy belted shirt dress made for long, warm days.", details: ["100% linen", "Removable belt", "Button front"], stock: s(3, 3, 3, 3, 2, 2), isNew: true, status: "active", createdAt: "2026-12-01" },
  { id: "p9", slug: "heartline-knit-top", name: "Heartline Knit Top", categoryId: "c2", price: 2890, compareAtPrice: 3590, images: ["/placeholders/p13.svg", "/placeholders/p5.svg"], description: "A fitted ribbed knit with a delicate heart-shaped neckline.", details: ["Cotton-rich rib knit", "Stretch fit"], stock: s(5, 5, 4, 3, 0, 0), isNew: false, status: "active", createdAt: "2026-08-15" },
  { id: "p10", slug: "olive-two-piece-set", name: "Olive Two-Piece Set", categoryId: "c4", price: 8290, images: ["/placeholders/p12.svg", "/placeholders/p4.svg"], description: "Vest and tailored shorts in a rich olive suiting fabric.", details: ["Suiting blend", "Vest + shorts", "Lined"], stock: s(1, 2, 2, 1, 0, 0), isNew: true, status: "draft", createdAt: "2026-12-02" },
];

export const sizeGuides: SizeGuide[] = [
  { id: "sg1", name: "Dresses & Sets", unit: "in", columns: ["Bust", "Waist", "Hip", "Length"], note: "Measurements are body measurements. If you are between sizes, choose the larger size.", rows: [
    { size: "UK 6 - XS", values: ["32", "25", "35", "44"] }, { size: "UK 8 - S", values: ["34", "27", "37", "44.5"] },
    { size: "UK 10 - M", values: ["36", "29", "39", "45"] }, { size: "UK 12 - L", values: ["38", "31", "41", "45.5"] },
    { size: "UK 14 - XL", values: ["40", "33", "43", "46"] }, { size: "UK 16 - XXL", values: ["42", "35", "45", "46.5"] } ] },
  { id: "sg2", name: "Tops & Shirts", unit: "in", columns: ["Bust", "Shoulder", "Sleeve", "Length"], rows: [
    { size: "UK 6 - XS", values: ["33", "14", "22", "24"] }, { size: "UK 8 - S", values: ["35", "14.5", "22.5", "24.5"] },
    { size: "UK 10 - M", values: ["37", "15", "23", "25"] }, { size: "UK 12 - L", values: ["39", "15.5", "23.5", "25.5"] },
    { size: "UK 14 - XL", values: ["41", "16", "24", "26"] }, { size: "UK 16 - XXL", values: ["43", "16.5", "24.5", "26.5"] } ] },
  { id: "sg3", name: "Skirts & Bottoms", unit: "in", columns: ["Waist", "Hip", "Length"], rows: [
    { size: "UK 6 - XS", values: ["25", "35", "30"] }, { size: "UK 8 - S", values: ["27", "37", "30.5"] },
    { size: "UK 10 - M", values: ["29", "39", "31"] }, { size: "UK 12 - L", values: ["31", "41", "31.5"] },
    { size: "UK 14 - XL", values: ["33", "43", "32"] }, { size: "UK 16 - XXL", values: ["35", "45", "32.5"] } ] },
];

export const orders: Order[] = [
  { id: "o1", number: "SL1024", createdAt: "2026-12-03T09:12:00", status: "confirmed", payment: "Cash on Delivery",
    customer: { name: "Nethmi Perera", email: "nethmi.p@example.com", phone: "077 123 4567" },
    shipping: { address: "45/2, Temple Road", city: "Nugegoda", district: "Colombo", postalCode: "10250" },
    items: [{ productId: "p1", name: "Laced Lace-Up Back Shirt", size: "UK 6 - XS", qty: 1, price: 3790, image: "/placeholders/p2.svg" }], shippingFee: 400, note: "Please call before delivery." },
  { id: "o2", number: "SL1023", createdAt: "2026-12-03T08:40:00", status: "confirmed", payment: "Card",
    customer: { name: "Ishara Fernando", email: "ishara.f@example.com", phone: "071 987 6543" },
    shipping: { address: "12, Lake Drive", apartment: "Apt 3B", city: "Kandy", district: "Kandy", postalCode: "20000" },
    items: [{ productId: "p2", name: "Rosette Midi Dress", size: "UK 8 - S", qty: 1, price: 6490, image: "/placeholders/p1.svg" }, { productId: "p9", name: "Heartline Knit Top", size: "UK 8 - S", qty: 2, price: 2890, image: "/placeholders/p13.svg" }], shippingFee: 400 },
  { id: "o3", number: "SL1022", createdAt: "2026-12-02T19:05:00", status: "confirmed", payment: "Bank Transfer",
    customer: { name: "Dilini Jayasuriya", email: "dilini.j@example.com", phone: "076 555 1212" },
    shipping: { address: "No. 8, Galle Road", city: "Mount Lavinia", district: "Colombo" },
    items: [{ productId: "p4", name: "Secret Garden Co-ord Set", size: "UK 10 - M", qty: 1, price: 7890, image: "/placeholders/p4.svg" }, { productId: "p6", name: "Ivory Puff Sleeve Blouse", size: "UK 10 - M", qty: 1, price: 3290, image: "/placeholders/p10.svg" }, { productId: "p7", name: "Midnight Satin Slip Skirt", size: "UK 10 - M", qty: 1, price: 3990, image: "/placeholders/p7.svg" }], shippingFee: 0 },
  { id: "o4", number: "SL1021", createdAt: "2026-12-01T14:22:00", status: "shipped", payment: "Cash on Delivery",
    customer: { name: "Sachini Wickramasinghe", email: "sachini.w@example.com", phone: "070 222 3344" },
    shipping: { address: "221, Main Street", city: "Negombo", district: "Gampaha", postalCode: "11500" },
    items: [{ productId: "p5", name: "Blush Wrap Dress", size: "UK 8 - S", qty: 1, price: 5590, image: "/placeholders/p6.svg" }], shippingFee: 400,
    shipment: { courier: "Koombiyo", tracking: "KB55120934", shippedAt: "2026-12-02T10:00:00" } },
  { id: "o5", number: "SL1020", createdAt: "2026-11-30T11:10:00", status: "shipped", payment: "Card",
    customer: { name: "Tharushi Silva", email: "tharushi.s@example.com", phone: "072 444 9090" },
    shipping: { address: "3/1, Hill Street", city: "Galle", district: "Galle", postalCode: "80000" },
    items: [{ productId: "p3", name: "Sage Pleated Skirt", size: "UK 6 - XS", qty: 1, price: 4290, image: "/placeholders/p3.svg" }], shippingFee: 400,
    shipment: { courier: "Domex", tracking: "DX88231001", shippedAt: "2026-12-01T09:30:00" } },
];

// ---- helpers ----
export const formatRs = (n: number) => `Rs ${n.toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const getProduct = (slug: string) => products.find((p) => p.slug === slug && p.status === "active");
export const getCategory = (slug: string) => categories.find((c) => c.slug === slug && c.visible);
export const categoryById = (id: string) => categories.find((c) => c.id === id);
export const activeProducts = () => products.filter((p) => p.status === "active");
export const newArrivals = () => activeProducts().filter((p) => p.isNew).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const specialOffers = () => activeProducts().filter((p) => p.compareAtPrice && p.compareAtPrice > p.price);
export const relatedProducts = (p: Product, n = 4) => {
  const same = activeProducts().filter((x) => x.id !== p.id && x.categoryId === p.categoryId);
  const others = activeProducts().filter((x) => x.id !== p.id && x.categoryId !== p.categoryId);
  return [...same, ...others].slice(0, n);
};
export const totalStock = (p: Product) => Object.values(p.stock).reduce((a, b) => a + (b ?? 0), 0);
export const orderTotal = (o: Order) => o.items.reduce((a, i) => a + i.price * i.qty, 0) + o.shippingFee;
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.secretlife.lk";
