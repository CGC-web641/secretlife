import "server-only";
import { InternalError } from "@/server/lib/errors";
import { extendDeps } from "@/server/lib/lazy-deps";
import { createAuditModule, type AuditServices } from "@/server/modules/audit";
import { createAuthModule, type AuthServices } from "@/server/modules/auth";
import { createCatalogModule, type CatalogServices } from "@/server/modules/catalog";
import { createCheckoutModule, PendingCardPaymentStarter, type CheckoutServices } from "@/server/modules/checkout";
import { createCustomersModule, type CustomersServices } from "@/server/modules/customers";
import { createDashboardModule, type DashboardServices } from "@/server/modules/dashboard";
import { createHealthModule } from "@/server/modules/health";
import { createJobsModule, type JobsServices } from "@/server/modules/jobs";
import { createMarketingModule, type MarketingServices } from "@/server/modules/marketing";
import { createReviewsModule, type ReviewsServices } from "@/server/modules/reviews";
import { createNotificationsModule, type NotificationsServices } from "@/server/modules/notifications";
import { createOrdersModule, type OrdersServices } from "@/server/modules/orders";
import { createPaymentsModule, type PaymentsServices } from "@/server/modules/payments";
import { createPricingModule, type PricingServices } from "@/server/modules/pricing";
import { createProofsModule, type ProofsServices } from "@/server/modules/proofs";
import { createSecurityModule, type SecurityServices } from "@/server/modules/security";
import { createSeoModule, type SeoServices } from "@/server/modules/seo";
import { createSettingsModule, type SettingsServices } from "@/server/modules/settings";
import { createUploadsModule, type UploadsServices } from "@/server/modules/uploads";
import type { Ports, Services } from "./container-types";

// Module wiring for the composition root (split from container.ts): each module gets the ports it
// needs and the small cross-module ports other modules implement, resolved lazily.

/** Builds a value on first use, then reuses it for the rest of the request. */
export function lazy<T>(factory: () => T): () => T {
  let box: { readonly value: T } | undefined;
  return () => (box ??= { value: factory() }).value;
}

/** Checkout needs a port from six modules; each getter resolves its module on first use. */
function wireCheckout(
  ports: Ports,
  m: {
    readonly customers: () => CustomersServices; readonly orders: () => OrdersServices; readonly catalog: () => CatalogServices;
    readonly settings: () => SettingsServices; readonly pricing: () => PricingServices; readonly uploads: () => UploadsServices;
    readonly payments: () => PaymentsServices;
  },
): CheckoutServices {
  return createCheckoutModule(extendDeps(ports, {
    get guard() { return m.customers().guard; },
    get customers() { return m.customers().account; },
    get addressBook() { return m.customers().addresses; },
    get orders() { return m.orders().forCheckout; },
    get catalog() { return m.catalog().forCheckout; },
    get stock() { return m.catalog().stock; },
    get settings() { return m.settings().forCheckout; },
    get quotes() { return m.pricing().quotes; },
    get photos() { return m.uploads().lifecycle; },
    // Without merchant settings (local development) card orders wait on the account page.
    get cardPayments() { return ports.payhereConfig ? m.payments().card : new PendingCardPaymentStarter(); },
  }));
}

/** Payments needs the order store, the slip lookup and both realms' guards. */
function wireOrders(ports: Ports, m: { readonly auth: () => AuthServices; readonly catalog: () => CatalogServices; readonly uploads: () => UploadsServices; readonly settings: () => SettingsServices; readonly proofs: () => ProofsServices }): OrdersServices {
  return createOrdersModule(extendDeps(ports, {
    get guard() { return m.auth().guard; },
    get media() { return m.uploads().access; },
    get retention() { return m.uploads().lifecycle; },
    get settings() { return m.settings().forOrders; },
    get proofs() { return m.proofs().forOrders; },
    get files() { return m.uploads().proofMedia; },
    get productStock() { return m.catalog().stock; },
    get reviewLink() { return m.settings().forNotifications; },
  }));
}

function wireProofs(ports: Ports, m: { readonly auth: () => AuthServices; readonly orders: () => OrdersServices; readonly uploads: () => UploadsServices; readonly settings: () => SettingsServices }): ProofsServices {
  return createProofsModule(extendDeps(ports, {
    get guard() { return m.auth().guard; },
    get orders() { return m.orders().forProofs; },
    get files() { return m.uploads().proofMedia; },
    get settings() { return m.settings().forProofs; },
  }));
}

function wirePayments(
  ports: Ports,
  m: { readonly auth: () => AuthServices; readonly customers: () => CustomersServices; readonly orders: () => OrdersServices; readonly uploads: () => UploadsServices },
): PaymentsServices {
  return createPaymentsModule(extendDeps(ports, {
    get config() {
      if (!ports.payhereConfig) throw new InternalError("PayHere merchant settings are not set");
      return ports.payhereConfig;
    },
    get orders() { return m.orders().forPayments; },
    get stock() { return m.orders().stock; },
    get slips() { return m.uploads().forPayments; },
    get staff() { return m.auth().guard; },
    get customers() { return m.customers().guard; },
  }));
}

function wireNotifications(
  ports: Ports,
  m: { readonly auth: () => AuthServices; readonly orders: () => OrdersServices; readonly customers: () => CustomersServices; readonly proofs: () => ProofsServices; readonly settings: () => SettingsServices; readonly marketing: () => MarketingServices },
): NotificationsServices {
  return createNotificationsModule(extendDeps(ports, {
    get guard() { return m.auth().guard; },
    get staff() { return m.auth().forNotifications; },
    get orders() { return m.orders().forNotifications; },
    get customers() { return m.customers().forNotifications; },
    get proofs() { return m.proofs().forNotifications; },
    get settings() { return m.settings().forNotifications; },
    get newsletter() { return m.marketing().newsletter; },
  }));
}

/** Marketing reads its audience from customers and queues through the outbox notifications delivers. */
function wireMarketing(
  ports: Ports,
  m: { readonly auth: () => AuthServices; readonly customers: () => CustomersServices; readonly settings: () => SettingsServices; readonly uploads: () => UploadsServices; readonly notifications: () => NotificationsServices },
): MarketingServices {
  return createMarketingModule(extendDeps(ports, {
    get guard() { return m.auth().guard; },
    get staff() { return m.auth().forNotifications; },
    get customers() { return m.customers().forMarketing; },
    get settings() { return m.settings().forNotifications; },
    get images() { return m.uploads().access; },
    get queue() { return m.notifications().jobMessages; },
  }));
}

function wireUploads(ports: Ports, m: { readonly auth: () => AuthServices; readonly orders: () => OrdersServices; readonly settings: () => SettingsServices }): UploadsServices {
  return createUploadsModule(extendDeps(ports, {
    get guard() { return m.auth().guard; },
    get orders() { return m.orders().forUploads; },
    get limits() { return m.settings().uploads; },
  }));
}

/** The jobs call into six modules; each getter resolves its module when a job first needs it. */
function wireJobs(
  ports: Ports,
  m: {
    readonly auth: () => AuthServices; readonly notifications: () => NotificationsServices; readonly payments: () => PaymentsServices;
    readonly uploads: () => UploadsServices; readonly orders: () => OrdersServices; readonly proofs: () => ProofsServices;
    readonly security: () => SecurityServices; readonly marketing: () => MarketingServices;
  },
): JobsServices {
  return createJobsModule(extendDeps(ports, {
    get guard() { return m.auth().guard; },
    services: {
      get outbox() { return m.notifications().processor; },
      get jobMessages() { return m.notifications().jobMessages; },
      get expiry() { return m.payments().expiry; },
      get reconciliation() { return m.payments().reconciliation; },
      get retrieval() { return m.payments().retrieval; },
      get settlement() { return m.payments().settlement; },
      get uploads() { return m.uploads().lifecycle; },
      get addresses() { return m.orders().addressRetention; },
      get followUp() { return m.orders().followUp; },
      get reminders() { return m.proofs().reminders; },
      get securityAlerts() { return m.security().alerts; },
      get campaigns() { return m.marketing().delivery; },
      get newsletter() { return m.marketing().newsletter; },
    },
  }));
}

/** Notifications and marketing need each other (the confirmation email; the campaign queue). */
function wireMessaging(
  ports: Ports,
  m: {
    readonly auth: () => AuthServices; readonly orders: () => OrdersServices; readonly customers: () => CustomersServices; readonly proofs: () => ProofsServices;
    readonly settings: () => SettingsServices; readonly uploads: () => UploadsServices;
  },
): { notifications: () => NotificationsServices; marketing: () => MarketingServices } {
  const notifications: () => NotificationsServices = lazy(() => wireNotifications(ports, { ...m, marketing }));
  const marketing: () => MarketingServices = lazy(() => wireMarketing(ports, { ...m, notifications }));
  return { notifications, marketing };
}

/** Customers use orders (deletion, export), the newsletter list, the staff guard and reviews (bans, erasure). */
function wireCustomers(
  ports: Ports,
  m: { readonly auth: () => AuthServices; readonly orders: () => OrdersServices; readonly marketing: () => MarketingServices; readonly reviews: () => ReviewsServices },
): CustomersServices {
  return createCustomersModule(extendDeps(ports, {
    get orders() { return m.orders().forCustomers; },
    get newsletter() { return m.marketing().newsletter; },
    get staff() { return m.auth().guard; },
    get reviews() { return m.reviews().forCustomers; },
  }));
}

/** Reviews read product names from catalog, purchases from orders and names from customers. */
function wireReviews(
  ports: Ports,
  m: { readonly auth: () => AuthServices; readonly customers: () => CustomersServices; readonly catalog: () => CatalogServices; readonly orders: () => OrdersServices },
): ReviewsServices {
  return createReviewsModule(extendDeps(ports, {
    get guard() { return m.customers().guard; },
    get authors() { return m.customers().forNotifications; },
    get staff() { return m.auth().guard; },
    get products() { return m.catalog().forReviews; },
    get purchases() { return m.orders().forReviews; },
  }));
}

/** The read-only owner views (prompt 13): the dashboard and the audit-log viewer. */
/** Read-only views: the owner's dashboard and audit log, and the public SEO data (prompt 14). */
function wireViews(
  ports: Ports,
  m: { readonly auth: () => AuthServices; readonly uploads: () => UploadsServices; readonly catalog: () => CatalogServices; readonly settings: () => SettingsServices },
): { dashboard: () => DashboardServices; audit: () => AuditServices; seo: () => SeoServices; security: () => SecurityServices } {
  return {
    dashboard: lazy(() => createDashboardModule(extendDeps(ports, { get guard() { return m.auth().guard; }, get thumbnails() { return m.uploads().proofMedia; } }))),
    audit: lazy(() => createAuditModule(extendDeps(ports, { get guard() { return m.auth().guard; } }))),
    seo: lazy(() => createSeoModule(extendDeps(ports, { get catalog() { return m.catalog().public; }, get settings() { return m.settings().forSeo; } }))),
    security: lazy(() => createSecurityModule(ports)),
  };
}

/** Catalog and settings each need a small port from the other; the getters resolve on first use. */
function wireStore(
  ports: Ports,
  m: { readonly auth: () => AuthServices; readonly uploads: () => UploadsServices },
): { catalog: () => CatalogServices; settings: () => SettingsServices } {
  const catalog: () => CatalogServices = lazy(() =>
    createCatalogModule(extendDeps(ports, { get guard() { return m.auth().guard; }, get storeOptions() { return settings().options; }, get images() { return m.uploads().forCatalog; } })),
  );
  const settings: () => SettingsServices = lazy(() =>
    createSettingsModule(extendDeps(ports, { get guard() { return m.auth().guard; }, get optionUsage() { return catalog().optionUsage; }, get images() { return m.uploads().access; } })),
  );
  return { catalog, settings };
}

/**
 * Wires module services from ports, each built on first use so a request only constructs
 * (and connects) what it touches. Shared by production and test containers.
 */
export function wireServices(ports: Ports): Services {
  const health = lazy(() => createHealthModule(ports).health);
  const auth = lazy(() => createAuthModule(ports));
  const orders: () => OrdersServices = lazy(() => wireOrders(ports, { auth, catalog, uploads, settings, proofs }));
  const proofs: () => ProofsServices = lazy(() => wireProofs(ports, { auth, orders, uploads, settings }));
  const customers: () => CustomersServices = lazy(() => wireCustomers(ports, { auth, orders, marketing, reviews }));
  const reviews: () => ReviewsServices = lazy(() => wireReviews(ports, { auth, customers, catalog, orders }));
  const { catalog, settings } = wireStore(ports, { auth, uploads: () => uploads() });
  const pricing = lazy(() => createPricingModule(extendDeps(ports, { get catalog() { return catalog().prices; }, get settings() { return settings().options; } })));
  const uploads: () => UploadsServices = lazy(() => wireUploads(ports, { auth, orders, settings }));
  const payments: () => PaymentsServices = lazy(() => wirePayments(ports, { auth, customers, orders, uploads }));
  const checkout = lazy(() => wireCheckout(ports, { customers, orders, catalog, settings, pricing, uploads, payments }));
  const { notifications, marketing } = wireMessaging(ports, { auth, orders, customers, proofs, settings, uploads });
  const { dashboard, audit, seo, security } = wireViews(ports, { auth, uploads, catalog, settings });
  const jobs = lazy(() => wireJobs(ports, { auth, notifications, payments, uploads, orders, proofs, security, marketing }));
  return {
    get health() { return health(); },
    get auth() { return auth(); },
    get customers() { return customers(); },
    get dashboard() { return dashboard(); },
    get audit() { return audit(); },
    get orders() { return orders(); },
    get catalog() { return catalog(); },
    get settings() { return settings(); },
    get pricing() { return pricing(); },
    get uploads() { return uploads(); },
    get checkout() { return checkout(); },
    get payments() { return payments(); },
    get proofs() { return proofs(); },
    get notifications() { return notifications(); },
    get marketing() { return marketing(); },
    get reviews() { return reviews(); },
    get jobs() { return jobs(); },
    get seo() { return seo(); },
    get security() { return security(); },
  };
}
