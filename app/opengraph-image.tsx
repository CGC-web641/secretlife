import { ImageResponse } from "next/og";
import { BrandOgCard, OG_SIZE } from "@/features/og-images";
import { loadOgFonts } from "@/server/http/og-assets";

// The site-wide share image (prompt 14). Pages without their own inherit it.
export const alt = "Secret Life: personalised photo frames and wall art in Sri Lanka";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image(): Promise<ImageResponse> {
  return new ImageResponse(<BrandOgCard />, { ...OG_SIZE, fonts: [...(await loadOgFonts())] });
}
