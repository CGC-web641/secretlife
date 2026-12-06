import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SITE_URL } from "@/lib/data";
import "./globals.css";

// Self-hosted fonts (no third-party request = faster LCP & better Core Web Vitals)
const jost = localFont({ src: "./fonts/Jost.woff2", weight: "100 900", variable: "--font-jost", display: "swap" });
const poiret = localFont({ src: "./fonts/PoiretOne.woff2", weight: "400", variable: "--font-poiret", display: "swap" });
const cormorant = localFont({
  src: [
    { path: "./fonts/Cormorant-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Cormorant-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Cormorant-400-italic.woff2", weight: "400", style: "italic" },
    { path: "./fonts/Cormorant-500-italic.woff2", weight: "500", style: "italic" },
  ],
  variable: "--font-cormorant",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Secret Life | Women's Clothing Online in Sri Lanka", template: "%s | Secret Life" },
  description: "Secret Life — the place of secret hearts. Shop dresses, tops, skirts and sets online in Sri Lanka with island-wide delivery.",
  keywords: ["women's clothing Sri Lanka", "dresses online Sri Lanka", "Secret Life", "online fashion store Sri Lanka"],
  openGraph: { type: "website", siteName: "Secret Life", locale: "en_LK", images: ["/brand/secretlife-logo.png"] },
  twitter: { card: "summary_large_image" },
  icons: { icon: "/brand/icon.png", apple: "/brand/icon.png" },
  alternates: { canonical: "/" },
};

export const viewport: Viewport = { themeColor: "#111111" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${jost.variable} ${poiret.variable} ${cormorant.variable}`}>
      <body>{children}</body>
    </html>
  );
}
