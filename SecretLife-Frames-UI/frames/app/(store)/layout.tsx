import { AnnouncementBar } from "@/components/store/AnnouncementBar";
import { Header } from "@/components/store/Header";
import { Footer } from "@/components/store/Footer";
import { CartDrawer } from "@/components/store/CartDrawer";
import { WhatsAppButton } from "@/components/store/WhatsAppButton";
import { SITE_URL } from "@/lib/data";

const orgJsonLd = {
  "@context": "https://schema.org",
  "@type": "Store",
  name: "Secret Life",
  slogan: "The place of secret hearts",
  description: "Personalised photo frames and wall art — edited, printed and framed in Sri Lanka.",
  url: SITE_URL,
  logo: `${SITE_URL}/brand/secretlife-logo.png`,
  address: { "@type": "PostalAddress", addressCountry: "LK" },
  sameAs: ["https://www.facebook.com/"],
};

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AnnouncementBar />
      <Header />
      <main>{children}</main>
      <Footer />
      <CartDrawer />
      <WhatsAppButton />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }} />
    </>
  );
}
