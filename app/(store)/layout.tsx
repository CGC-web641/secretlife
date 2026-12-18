import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { Header } from "@/components/layout/Header";
import { storeNav } from "@/components/layout/store-nav";
import { Footer } from "@/components/layout/Footer";
import { CartDrawer } from "@/features/cart";
import { WhatsAppButton } from "@/components/layout/WhatsAppButton";
import { SITE_URL } from "@/lib/site";
import { catalogPages } from "@/server/http/catalog-pages";
import { seoPages } from "@/server/http/seo-pages";
import { organizationGraph } from "@/server/modules/seo";
import { JsonLd } from "@/components/ui/JsonLd";
import { customerLogoutAction } from "./(customer-auth)/actions";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  // Shop name, contact and social profiles come from the owner's settings (cached, `settings` tag).
  // The header menu lists the visible categories, like the home page's occasion strip.
  const [{ delivery }, shop, categories] = await Promise.all([catalogPages.storeOptions(), seoPages.shop(), catalogPages.categories()]);
  return (
    <>
      <AnnouncementBar />
      <Header nav={storeNav(categories)} logoutAction={customerLogoutAction} />
      <main>{children}</main>
      <Footer />
      <CartDrawer delivery={delivery} />
      <WhatsAppButton />
      <JsonLd data={organizationGraph(shop, SITE_URL)} />
    </>
  );
}
