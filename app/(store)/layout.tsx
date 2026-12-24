import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { Header } from "@/components/layout/Header";
import { storeNav } from "@/components/layout/store-nav";
import { Footer } from "@/components/layout/Footer";
import { CartDrawer } from "@/features/cart";
import { WhatsAppButton } from "@/components/layout/WhatsAppButton";
import { ChristmasGreeting, Snowfall } from "@/features/seasonal";
import { SITE_URL } from "@/lib/site";
import { whatsappLink } from "@/shared/whatsapp";
import { catalogPages } from "@/server/http/catalog-pages";
import { seoPages } from "@/server/http/seo-pages";
import { organizationGraph } from "@/server/modules/seo";
import { JsonLd } from "@/components/ui/JsonLd";
import { customerLogoutAction } from "./(customer-auth)/actions";
import { subscribeAction, subscribeCheckAction } from "./newsletter/actions";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  // Shop name, contact and social profiles come from the owner's settings (cached, `settings` tag).
  // The header menu links to the home page's sections; the same cached home view says which are shown.
  const [{ delivery }, shop, home] = await Promise.all([catalogPages.storeOptions(), seoPages.shop(), catalogPages.home()]);
  const whatsapp = whatsappLink(shop.whatsappNumber);
  return (
    <>
      <AnnouncementBar freeDeliveryCents={delivery.freeThresholdCents} />
      <Header nav={storeNav({ categories: home.categories, hasNewArrivals: home.newArrivals.length > 0, hasOffer: home.topOffer !== null })} logoutAction={customerLogoutAction} />
      <main className="storefront">{children}</main>
      <Footer email={shop.supportEmail} phone={shop.whatsappNumber} whatsapp={whatsapp} social={shop.socialLinks} subscribe={subscribeAction} loadCheck={subscribeCheckAction} />
      <CartDrawer delivery={delivery} />
      <WhatsAppButton href={whatsapp} />
      {/* Christmas 2026: both switch themselves off after 28 December (ADR 0035). */}
      <Snowfall />
      <ChristmasGreeting />
      <JsonLd data={organizationGraph(shop, SITE_URL)} />
    </>
  );
}
