import "server-only";

import type { DeliverySettingsDto, ProductDto } from "@/shared/catalog";
import { absoluteUrl, centsToDecimal, squish } from "./domain/text";
import { sizeOffers, type SizeOffer } from "./offers";

// Product feed for Google Merchant Center and Meta Commerce Manager (prompt 14, SEO guide §12):
// RSS 2.0 with the Google `g:` namespace, one item per product × size, grouped by product.
// TODO(seo-guide): §12 isn't in the repo; fields follow Google's product data specification.

export const FEED_CONTENT_TYPE = "application/rss+xml; charset=utf-8";
const G_NS = "http://base.google.com/ns/1.0";

/** Google's taxonomy, as the full path text (accepted in place of the numeric id). */
const GOOGLE_CATEGORY: Record<ProductDto["kind"], string> = {
  personalised: "Home & Garden > Decor > Picture Frames",
  wall_art: "Home & Garden > Decor > Artwork > Posters, Prints, & Visual Artwork",
};

/** XML 1.0 allows tab, newline, carriage return and everything from U+0020 except U+FFFE/U+FFFF. */
function isXmlChar(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code !== 0xfffe && code !== 0xffff);
}

/** Escapes text for an XML element or attribute and drops characters XML can't carry. */
export function xmlEscape(text: string): string {
  return Array.from(text).filter(isXmlChar).join("").replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;").replace(/'/gu, "&apos;");
}

/** "3490.00 LKR", the price format Merchant Center expects. */
export const feedPrice = (cents: number): string => `${centsToDecimal(cents)} LKR`;

const el = (name: string, value: string): string => `<${name}>${xmlEscape(value)}</${name}>`;

export interface FeedInput {
  readonly origin: string;
  readonly shopName: string;
  readonly delivery: DeliverySettingsDto;
  readonly products: readonly ProductDto[];
  /** When the feed is generated (the injected clock), for the sale's effective-date interval. */
  readonly now: Date;
}

/** A stable item id under Google's 50-character limit: product and size id prefixes. */
export const feedItemId = (productId: string, sizeId: string): string => `${productId.slice(0, 18)}-${sizeId.slice(0, 18)}`;

function itemXml(p: ProductDto, o: SizeOffer, input: FeedInput): string {
  const [first, ...more] = p.images.map((i) => absoluteUrl(input.origin, i.url));
  const sale = o.onSale
    ? [el("g:sale_price", feedPrice(o.priceCents)), ...(p.discountEndsAt ? [el("g:sale_price_effective_date", `${input.now.toISOString()}/${p.discountEndsAt}`)] : [])]
    : [];
  return [
    "<item>",
    el("g:id", feedItemId(p.id, o.sizeId)),
    el("g:item_group_id", p.id),
    el("title", `${squish(p.name)} – ${o.label} (${o.dims})`.slice(0, 150)),
    el("description", squish(p.description).slice(0, 5000)),
    el("link", absoluteUrl(input.origin, `/products/${p.slug}`)),
    ...(first ? [el("g:image_link", first)] : []),
    ...more.slice(0, 10).map((url) => el("g:additional_image_link", url)),
    el("g:availability", o.available ? "in_stock" : "out_of_stock"),
    el("g:price", feedPrice(o.regularCents)),
    ...sale,
    el("g:brand", input.shopName),
    el("g:condition", "new"),
    el("g:identifier_exists", "no"),
    el("g:google_product_category", GOOGLE_CATEGORY[p.kind]),
    el("g:product_type", p.kind === "personalised" ? "Personalised Photo Frames" : "Wall Art"),
    el("g:size", o.label),
    `<g:shipping>${el("g:country", "LK")}${el("g:price", feedPrice(input.delivery.feeCents))}</g:shipping>`,
    "</item>",
  ].join("");
}

/** The whole feed. Products come from the catalog service, so drafts and archived ones are absent. */
export function productFeedXml(input: FeedInput): string {
  const items = input.products.flatMap((p) => sizeOffers(p).map((o) => itemXml(p, o, input)));
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:g="${G_NS}"><channel>`,
    el("title", `${input.shopName} products`),
    el("link", `${input.origin}/`),
    el("description", "Personalised photo frames and wall art, delivered island-wide in Sri Lanka."),
    ...items,
    "</channel></rss>",
  ].join("\n");
}
