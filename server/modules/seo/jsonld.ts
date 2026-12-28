import "server-only";

import type {
  BreadcrumbList, CollectionPage, FAQPage, Graph, MerchantReturnPolicy, Offer, OfferShippingDetails, Organization, Product, WebSite, WithContext,
} from "schema-dts";
import { COLOMBO_OFFSET_MS } from "@/server/lib/time";
import type { DeliverySettingsDto, ProductCardDto, ProductDto } from "@/shared/catalog";
import type { SocialProfile } from "@/shared/schemas/settings";
import { absoluteUrl, centsToDecimal, squish } from "./domain/text";
import { BRAND } from "./metadata";
import { sizeOffers } from "./offers";

// Structured data builders (prompt 14). Each returns a schema-dts type, so a misspelt property or a
// wrong value type fails `tsc`. Render the result only through <JsonLd> (lib/json-ld.ts escapes it).
// Prices come from the pricing engine through `sizeOffers`, never from a stored total.

const CONTEXT = "https://schema.org" as const;
const IN_STOCK = "https://schema.org/InStock" as const;
const OUT_OF_STOCK = "https://schema.org/OutOfStock" as const;

/** The public shop identity (settings → `SeoSettingsDto`). */
export interface ShopIdentity {
  readonly shopName: string;
  readonly supportEmail: string;
  readonly whatsappNumber: string;
  readonly socialLinks: readonly SocialProfile[];
}

/**
 * Days from approval to dispatch and in transit, per product kind.
 * TODO(client): confirm. Personalised: proof within a day, approval, then 2–3 days to print and
 * frame; wall art ships from stock. Transit: 2–4 working days island-wide (the shipping page).
 */
const HANDLING_DAYS = { personalised: [2, 5], wall_art: [1, 2] } as const;
const TRANSIT_DAYS = [2, 4] as const;

/** Organization + WebSite, linked by @id, for the home page. */
export function organizationGraph(shop: ShopIdentity, origin: string): Graph {
  const orgId = `${origin}/#organization`;
  const organization: Organization = {
    "@type": "Organization",
    "@id": orgId,
    name: shop.shopName,
    url: `${origin}/`,
    logo: absoluteUrl(origin, "/brand/secretlife-logo.png"),
    email: shop.supportEmail,
    contactPoint: { "@type": "ContactPoint", contactType: "customer service", telephone: shop.whatsappNumber, email: shop.supportEmail, areaServed: "LK", availableLanguage: ["en", "si"] },
    ...(shop.socialLinks.length > 0 ? { sameAs: shop.socialLinks.map((link) => link.url) } : {}),
  };
  const website: WebSite = { "@type": "WebSite", "@id": `${origin}/#website`, url: `${origin}/`, name: shop.shopName, inLanguage: "en-LK", publisher: { "@id": orgId } };
  return { "@context": CONTEXT, "@graph": [organization, website] };
}

function shippingDetails(kind: ProductDto["kind"], delivery: DeliverySettingsDto): OfferShippingDetails {
  const [handlingMin, handlingMax] = HANDLING_DAYS[kind];
  return {
    "@type": "OfferShippingDetails",
    shippingRate: { "@type": "MonetaryAmount", value: centsToDecimal(delivery.feeCents), currency: "LKR" },
    shippingDestination: { "@type": "DefinedRegion", addressCountry: "LK" },
    deliveryTime: {
      "@type": "ShippingDeliveryTime",
      handlingTime: { "@type": "QuantitativeValue", minValue: handlingMin, maxValue: handlingMax, unitCode: "DAY" },
      transitTime: { "@type": "QuantitativeValue", minValue: TRANSIT_DAYS[0], maxValue: TRANSIT_DAYS[1], unitCode: "DAY" },
    },
  };
}

/**
 * Personalised items can't be returned for a change of mind (the Terms of Sale); damaged items are
 * repaired, replaced or refunded. TODO(client): wall art has no stated return policy yet, so none is
 * published for it rather than guessing one.
 */
export function returnPolicy(kind: ProductDto["kind"]): MerchantReturnPolicy | null {
  if (kind !== "personalised") return null;
  return { "@type": "MerchantReturnPolicy", applicableCountry: "LK", returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted" };
}

/** The last Colombo calendar day a discount ending at `endsAt` still applies (schema.org Date). */
export function lastDayBefore(endsAt: string): string {
  return new Date(new Date(endsAt).getTime() - 1 + COLOMBO_OFFSET_MS).toISOString().slice(0, 10);
}

/** Product with one Offer per active size, each with shipping and (where stated) the return policy. */
/**
 * Product structured data. `rating` is the page's shown reviews (count and average); it adds
 * `aggregateRating` only when the page shows at least one review, so the markup matches the page.
 */
export function productJsonLd(
  product: ProductDto,
  ctx: { readonly origin: string; readonly delivery: DeliverySettingsDto; readonly rating?: { readonly count: number; readonly average: number | null } },
): WithContext<Product> {
  const url = absoluteUrl(ctx.origin, `/products/${product.slug}`);
  const shipping = shippingDetails(product.kind, ctx.delivery);
  const policy = returnPolicy(product.kind);
  const offers: Offer[] = sizeOffers(product).map((o) => ({
    "@type": "Offer",
    sku: `${product.id}:${o.sizeId}`,
    name: `${o.label} (${o.dims})`,
    url,
    price: centsToDecimal(o.priceCents),
    priceCurrency: "LKR",
    availability: o.available ? IN_STOCK : OUT_OF_STOCK,
    itemCondition: "https://schema.org/NewCondition",
    ...(o.onSale && product.discountEndsAt ? { priceValidUntil: lastDayBefore(product.discountEndsAt) } : {}),
    shippingDetails: shipping,
    ...(policy ? { hasMerchantReturnPolicy: policy } : {}),
  }));
  return {
    "@context": CONTEXT,
    "@type": "Product",
    "@id": `${url}#product`,
    name: squish(product.name),
    description: squish(product.description),
    url,
    sku: product.id,
    image: product.images.map((i) => absoluteUrl(ctx.origin, i.url)),
    brand: { "@type": "Brand", name: BRAND },
    category: product.kind === "personalised" ? "Personalised Photo Frames" : "Wall Art",
    ...(offers.length > 0 ? { offers } : {}),
    ...(ctx.rating && ctx.rating.count > 0 && ctx.rating.average !== null
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: ctx.rating.average, reviewCount: ctx.rating.count, bestRating: 5, worstRating: 1 } }
      : {}),
  };
}

export interface Crumb {
  readonly name: string;
  /** Omit for the current page (the last crumb). */
  readonly path?: string;
}

/** BreadcrumbList with positions from 1, absolute item URLs. */
export function breadcrumbJsonLd(trail: readonly Crumb[], origin: string): WithContext<BreadcrumbList> {
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: trail.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: squish(c.name),
      ...(c.path === undefined ? {} : { item: absoluteUrl(origin, c.path) }),
    })),
  };
}

/** CollectionPage whose ItemList lists the products in the order the page shows them. */
export function collectionJsonLd(
  view: { readonly slug: string; readonly name: string; readonly description: string },
  products: readonly Pick<ProductCardDto, "slug" | "name">[],
  origin: string,
): WithContext<CollectionPage> {
  const url = absoluteUrl(origin, `/collections/${view.slug}`);
  return {
    "@context": CONTEXT,
    "@type": "CollectionPage",
    "@id": `${url}#collection`,
    name: squish(view.name),
    description: squish(view.description),
    url,
    isPartOf: { "@id": `${origin}/#website` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: products.length,
      itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: absoluteUrl(origin, `/products/${p.slug}`), name: squish(p.name) })),
    },
  };
}

export interface Faq {
  readonly question: string;
  readonly answer: string;
}

/** FAQPage. Only for questions shown on the same page; null when there are none. */
export function faqJsonLd(faqs: readonly Faq[]): WithContext<FAQPage> | null {
  if (faqs.length === 0) return null;
  return {
    "@context": CONTEXT,
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: squish(f.question), acceptedAnswer: { "@type": "Answer", text: squish(f.answer) } })),
  };
}
