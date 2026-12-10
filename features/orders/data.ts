// Order mock data for the admin UI. Replace with the orders service later.
import { addOns, type TextField } from "@/features/catalog";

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

export const orderTotal = (o: Order) =>
  o.items.reduce((a, i) => a + i.price * i.qty, 0) + o.shippingFee + o.addOns.reduce((a, n) => a + (addOns.find((x) => x.name === n)?.price ?? 0), 0);
