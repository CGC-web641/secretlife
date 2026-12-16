import { ImageResponse } from "next/og";
import { BrandOgCard, CollectionOgCard, OG_SIZE } from "@/features/og-images";
import { catalogPages } from "@/server/http/catalog-pages";
import { loadOgFonts } from "@/server/http/og-assets";

// A collection's share image (prompt 14): name, description and number of pieces.
export const alt = "Secret Life collection";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

export default async function Image({ params }: Props): Promise<ImageResponse> {
  const [result, fonts] = await Promise.all([catalogPages.collection((await params).slug), loadOgFonts()]);
  if (result.kind !== "found") return new ImageResponse(<BrandOgCard />, { ...OG_SIZE, fonts: [...fonts] });
  const { name, description, products } = result.value;
  return new ImageResponse(<CollectionOgCard name={name} description={description} count={products.length} />, { ...OG_SIZE, fonts: [...fonts] });
}
