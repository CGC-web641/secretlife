import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SITE_URL } from "@/lib/site";
import { CartProvider } from "@/features/cart";
import "./globals.css";

// Self-hosted Montserrat for text (variable weight 100–900, Latin subset, SIL OFL: fonts/LICENSES.txt).
// No third-party request at runtime, which keeps LCP fast and sends no visitor data to a font CDN.
const montserrat = localFont({
  src: [
    { path: "./fonts/Montserrat-normal.woff2", weight: "100 900", style: "normal" },
    { path: "./fonts/Montserrat-italic.woff2", weight: "100 900", style: "italic" },
  ],
  variable: "--font-montserrat",
  display: "swap",
});
// Cormorant Garamond for headings and product names (`font-serif`, `.h-display`); italic on the home heading.
const cormorant = localFont({
  src: [
    { path: "./fonts/CormorantGaramond-normal.woff2", weight: "400 500", style: "normal" },
    { path: "./fonts/CormorantGaramond-italic.woff2", weight: "400 500", style: "italic" },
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

export const viewport: Viewport = { themeColor: "#1E1B19" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${montserrat.variable} ${cormorant.variable}`}>
      <body>
        <CartProvider>{children}</CartProvider>
      </body>
    </html>
  );
}
