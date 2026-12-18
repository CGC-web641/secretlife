import type { Metadata } from "next";
import Link from "next/link";
import { OrderStatusCard } from "@/features/customer-account";
import { loadAsCustomer } from "@/server/http/next-customer";

export const metadata: Metadata = { title: "Overview" };

export default async function AccountOverviewPage() {
  const { profile, latest } = await loadAsCustomer("/account", async (c, rc) => ({
    profile: await c.customers.account.getProfile(rc),
    latest: await c.orders.customerOrders.latestOrder(rc),
  }));
  return (
    <div className="space-y-8">
      <h1 className="h-display text-2xl">Hello, {profile.fullName.split(/\s+/)[0]}</h1>
      {latest ? <OrderStatusCard order={latest} /> : <p className="text-sm text-neutral-700">You haven&apos;t placed an order yet.</p>}
      <Link href="/collections/new-arrivals" className="btn-outline">Continue shopping</Link>
    </div>
  );
}
