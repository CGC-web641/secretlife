import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { CartDrawer } from "@/features/cart";
import { WhatsAppButton } from "@/components/layout/WhatsAppButton";
import { SITE_URL } from "@/lib/site";
import { catalogPages } from "@/server/http/catalog-pages";
import { JsonLd } from "@/components/ui/JsonLd";
import { customerLogoutAction } from "./(customer-auth)/actions";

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

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const { delivery } = await catalogPages.storeOptions();
  return (
    <>
      <AnnouncementBar />
      <Header logoutAction={customerLogoutAction} />
      <main>{children}</main>
      <Footer />
      <CartDrawer delivery={delivery} />
      <WhatsAppButton />
      <JsonLd data={orgJsonLd} />
    </>
  );
}
