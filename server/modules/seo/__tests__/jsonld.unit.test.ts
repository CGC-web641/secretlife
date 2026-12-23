import type { BreadcrumbList, CollectionPage, FAQPage, Graph, Product, WithContext } from "schema-dts";
import { describe, expect, it } from "vitest";
import { serializeJsonLd } from "@/lib/json-ld";
import { unitPrice } from "@/server/modules/pricing";
import { breadcrumbJsonLd, collectionJsonLd, faqJsonLd, lastDayBefore, organizationGraph, productJsonLd } from "../jsonld";
import { DELIVERY, ORIGIN, productDto } from "./fixtures";

// Compile-time check: every builder's result is assignable to its schema-dts type, so a misspelt
// property or a wrong value type fails `npm run typecheck` (the builders are also annotated).
const typed: [WithContext<Product>, WithContext<BreadcrumbList>, WithContext<CollectionPage>, Graph, WithContext<FAQPage> | null] = [
  productJsonLd(productDto(), { origin: ORIGIN, delivery: DELIVERY }),
  breadcrumbJsonLd([{ name: "Home", path: "/" }], ORIGIN),
  collectionJsonLd({ slug: "birthday", name: "Birthday", description: "Frames." }, [], ORIGIN),
  organizationGraph({ shopName: "Secret Life", supportEmail: "hello@secretlife.lk", whatsappNumber: "+94770000000", socialLinks: [] }, ORIGIN),
  faqJsonLd([]),
];

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
const asJson = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json;

/**
 * Structural JSON-LD check: an object at the top with the schema.org context (or a @graph), every
 * object node typed with a schema.org-style @type, every URL-ish value absolute https.
 */
function assertJsonLd(doc: unknown): void {
  const root = asJson(doc);
  expect(root !== null && typeof root === "object" && !Array.isArray(root)).toBe(true);
  if (root === null || typeof root !== "object" || Array.isArray(root)) return;
  expect(root["@context"]).toBe("https://schema.org");
  const walk = (node: Json, key: string): void => {
    if (Array.isArray(node)) return node.forEach((n) => walk(n, key));
    if (node === null || typeof node !== "object") {
      if (typeof node === "string" && ["url", "item", "logo", "image"].includes(key)) expect(node).toMatch(/^https:\/\//u);
      return;
    }
    const isRef = Object.keys(node).length === 1 && "@id" in node;
    if (!isRef && node !== root) expect(String(node["@type"])).toMatch(/^[A-Z][A-Za-z]+$/u);
    for (const [k, v] of Object.entries(node)) walk(v, k);
  };
  walk(root["@graph"] ?? root, "");
}

describe("productJsonLd", () => {
  const product = productDto();
  const doc = productJsonLd(product, { origin: ORIGIN, delivery: DELIVERY });
  const offers = asJson(doc.offers);

  it("has one Offer per size, priced by the pricing engine in LKR (cheapest colour)", () => {
    expect(Array.isArray(offers) && offers.length).toBe(2);
    const expected = product.sizes.map((s) => unitPrice(s.priceCents, 0, 0, null).price);
    expect(expected).toEqual([349_000, 549_000]);
    expect(offers).toMatchObject([
      { "@type": "Offer", price: "3490.00", priceCurrency: "LKR", name: "Small (6 × 8 in)", availability: "https://schema.org/InStock" },
      { "@type": "Offer", price: "5490.00", priceCurrency: "LKR", name: "Medium (12 × 16 in)" },
    ]);
  });

  it("applies a live discount through the engine, with priceValidUntil only when it has an end date", () => {
    const ending = productJsonLd(productDto({ discountPct: 10, discountEndsAt: "2026-12-31T18:30:00.000Z" }), { origin: ORIGIN, delivery: DELIVERY });
    const open = productJsonLd(productDto({ discountPct: 10, discountEndsAt: null }), { origin: ORIGIN, delivery: DELIVERY });
    expect(asJson(ending.offers)).toMatchObject([{ price: (unitPrice(349_000, 0, 0, 10).price / 100).toFixed(2), priceValidUntil: "2026-12-31" }, { priceValidUntil: "2026-12-31" }]);
    expect(JSON.stringify(open.offers)).not.toContain("priceValidUntil");
    expect(JSON.stringify(doc.offers)).not.toContain("priceValidUntil");
  });

  it("gives priceValidUntil as the last Colombo day the discount applies", () => {
    // Ends at 00:00 on 1 Jan in Colombo (18:30 UTC on 31 Dec): the last day is 31 Dec.
    expect(lastDayBefore("2026-12-31T18:30:00.000Z")).toBe("2026-12-31");
    // Ends at 10:00 Colombo on 5 Jan: still valid that day.
    expect(lastDayBefore("2027-01-05T04:30:00.000Z")).toBe("2027-01-05");
  });

  it("includes shipping details and, for personalised items, the no-change-of-mind return policy", () => {
    expect(offers).toMatchObject([{
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: { value: "400.00", currency: "LKR" },
        shippingDestination: { addressCountry: "LK" },
        deliveryTime: { handlingTime: { unitCode: "DAY" }, transitTime: { minValue: 2, maxValue: 4 } },
      },
      hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", applicableCountry: "LK", returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted" },
    }, {}]);
    const wallArt = productJsonLd(productDto({ kind: "wall_art" }), { origin: ORIGIN, delivery: DELIVERY });
    expect(JSON.stringify(wallArt.offers)).not.toContain("hasMerchantReturnPolicy");
  });

  it("marks every offer OutOfStock when wall art is sold out", () => {
    const out = productJsonLd(productDto({ kind: "wall_art", stock: { soldOut: true, quantity: null } }), { origin: ORIGIN, delivery: DELIVERY });
    expect(asJson(out.offers)).toMatchObject([{ availability: "https://schema.org/OutOfStock" }, { availability: "https://schema.org/OutOfStock" }]);
  });

  it("marks every offer OutOfStock when the product isn't purchasable", () => {
    const out = productJsonLd(productDto({ available: false, colours: [] }), { origin: ORIGIN, delivery: DELIVERY });
    expect(asJson(out.offers)).toMatchObject([{ availability: "https://schema.org/OutOfStock" }, { availability: "https://schema.org/OutOfStock" }]);
  });

  it("uses absolute image and page URLs and is well-formed JSON-LD", () => {
    expect(doc.image).toEqual(["https://assets.secretlife.lk/catalog/birthday.webp", `${ORIGIN}/placeholders/frame-2.svg`]);
    expect(doc.url).toBe(`${ORIGIN}/products/birthday-memory-frame`);
    for (const d of typed) if (d) assertJsonLd(d);
  });

  it("escapes </script> and HTML from admin-entered text when serialised", () => {
    const hostile = productJsonLd(productDto({ name: "Frame</script><script>alert(1)</script>", description: "Nice <!-- frame --> & more " }), { origin: ORIGIN, delivery: DELIVERY });
    const html = serializeJsonLd(hostile);
    expect(html).not.toMatch(/<\/script/iu);
    expect(html).not.toContain("<");
    expect(html).not.toContain(" ");
    expect(JSON.parse(html)).toEqual(asJson(hostile));
  });
});

describe("breadcrumbJsonLd", () => {
  it("numbers positions from 1 and leaves the current page without an item URL", () => {
    const doc = breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Birthday", path: "/collections/birthday" }, { name: "Birthday Memory Frame" }], ORIGIN);
    expect(asJson(doc.itemListElement)).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: `${ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: "Birthday", item: `${ORIGIN}/collections/birthday` },
      { "@type": "ListItem", position: 3, name: "Birthday Memory Frame" },
    ]);
  });
});

describe("collectionJsonLd", () => {
  it("lists the products in the order the page shows them", () => {
    const products = [{ slug: "c", name: "Charlie" }, { slug: "a", name: "Alpha" }, { slug: "b", name: "Bravo" }];
    const doc = collectionJsonLd({ slug: "birthday", name: "Birthday", description: "Frames for birthdays." }, products, ORIGIN);
    const list = asJson(doc.mainEntity);
    expect(list).toMatchObject({ "@type": "ItemList", numberOfItems: 3 });
    expect(list && typeof list === "object" && !Array.isArray(list) && list.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, url: `${ORIGIN}/products/c`, name: "Charlie" },
      { "@type": "ListItem", position: 2, url: `${ORIGIN}/products/a`, name: "Alpha" },
      { "@type": "ListItem", position: 3, url: `${ORIGIN}/products/b`, name: "Bravo" },
    ]);
    assertJsonLd(doc);
  });
});

describe("organizationGraph and faqJsonLd", () => {
  it("links Organization and WebSite and lists only the social profiles that are set", () => {
    const graph = organizationGraph({ shopName: "Secret Life", supportEmail: "hello@secretlife.lk", whatsappNumber: "+94771234567", socialLinks: [{ network: "instagram", url: "https://instagram.com/secretlife" }] }, ORIGIN);
    expect(asJson(graph["@graph"])).toMatchObject([
      { "@type": "Organization", "@id": `${ORIGIN}/#organization`, name: "Secret Life", sameAs: ["https://instagram.com/secretlife"] },
      { "@type": "WebSite", publisher: { "@id": `${ORIGIN}/#organization` } },
    ]);
    assertJsonLd(graph);
  });

  it("builds an FAQPage only when there are questions", () => {
    expect(faqJsonLd([])).toBeNull();
    const faq = faqJsonLd([{ question: "Do you deliver island-wide?", answer: "Yes, in 2–4 working days." }]);
    expect(asJson(faq?.mainEntity)).toEqual([{ "@type": "Question", name: "Do you deliver island-wide?", acceptedAnswer: { "@type": "Answer", text: "Yes, in 2–4 working days." } }]);
  });
});
