import { AnnouncementBar } from "@/components/store/AnnouncementBar";
import { Header } from "@/components/store/Header";
import { Footer } from "@/components/store/Footer";
import { CartProvider } from "@/components/store/CartProvider";
import { CartDrawer } from "@/components/store/CartDrawer";
import { WhatsAppButton } from "@/components/store/WhatsAppButton";
import { SITE_URL } from "@/lib/data";

const orgJsonLd = {
  "@context": "https://schema.org",
  "@type": "ClothingStore",
  name: "Secret Life",
  slogan: "The place of secret hearts",
  url: SITE_URL,
  logo: `${SITE_URL}/brand/secretlife-logo.png`,
  address: { "@type": "PostalAddress", addressCountry: "LK" },
  sameAs: ["https://www.facebook.com/"],
};

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <AnnouncementBar />
      <Header />
      <main>{children}</main>
      <Footer />
      <CartDrawer />
      <WhatsAppButton />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }} />
    </CartProvider>
  );
}
