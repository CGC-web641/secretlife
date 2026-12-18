import { ImageResponse } from "next/og";
import { BrandOgCard, OG_SIZE, ProductOgCard } from "@/features/og-images";
import { catalogPages } from "@/server/http/catalog-pages";
import { loadOgFonts, productOgPhoto } from "@/server/http/og-assets";
import { formatLkr } from "@/shared/format";

// A product's share image (prompt 14): photo, name and "From Rs X" (the pricing engine's low price).
export const alt = "Secret Life product";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

export default async function Image({ params }: Props): Promise<ImageResponse> {
  const [result, fonts] = await Promise.all([catalogPages.product((await params).slug), loadOgFonts()]);
  if (result.kind !== "found") return new ImageResponse(<BrandOgCard />, { ...OG_SIZE, fonts: [...fonts] });
  const p = result.value;
  const photo = await productOgPhoto(p.images[0]?.url);
  const fromPrice = p.priceRange ? formatLkr(p.priceRange.lowCents).replace(/\.00$/u, "") : null;
  return new ImageResponse(<ProductOgCard name={p.name} fromPrice={fromPrice} photo={photo} />, { ...OG_SIZE, fonts: [...fonts] });
}
