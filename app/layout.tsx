import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SITE_URL } from "@/lib/data";
import { CartProvider } from "@/components/store/CartProvider";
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
  title: { default: "Secret Life | Personalised Photo Frames & Wall Art in Sri Lanka", template: "%s | Secret Life" },
  description: "Turn your birthday, anniversary, graduation and wedding photos into beautifully edited, printed and framed keepsakes. Personalised photo frames and wall art with island-wide delivery in Sri Lanka.",
  keywords: ["photo frames Sri Lanka", "personalised photo frame", "custom photo frame gift", "wall art Sri Lanka", "anniversary gift Sri Lanka", "birthday photo frame", "Secret Life"],
  openGraph: { type: "website", siteName: "Secret Life", locale: "en_LK", images: ["/brand/secretlife-logo.png"] },
  twitter: { card: "summary_large_image" },
  icons: { icon: "/brand/icon.png", apple: "/brand/icon.png" },
  // No site-wide canonical here: child pages inherit it, which would point every page at the home page.
};

export const viewport: Viewport = { themeColor: "#111111" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${jost.variable} ${poiret.variable} ${cormorant.variable}`}>
      <body>
        <CartProvider>{children}</CartProvider>
      </body>
    </html>
  );
}
