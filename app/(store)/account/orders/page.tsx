import type { Metadata } from "next";
import Link from "next/link";
import { OrdersTable } from "@/features/customer-account";
import { loadAsCustomer } from "@/server/http/next-customer";
import { MyOrdersInput } from "@/server/modules/orders";

export const metadata: Metadata = { title: "My orders" };

type Props = { searchParams: Promise<{ cursor?: string }> };

export default async function MyOrdersPage({ searchParams }: Props) {
  const { cursor } = await searchParams;
  const params = MyOrdersInput.parse(cursor ? { cursor } : {});
  const page = await loadAsCustomer("/account/orders", (c, rc) => c.orders.customerOrders.listMyOrders(rc, params));
  return (
    <div className="space-y-6">
      <h1 className="h-display text-2xl">My orders</h1>
      {page.items.length === 0 ? <p className="text-sm text-neutral-700">No orders yet.</p> : <OrdersTable orders={page.items} />}
      <div className="flex gap-6 text-sm">
        {cursor && <Link href="/account/orders" className="link-underline">Newest orders</Link>}
        {page.nextCursor && <Link href={`/account/orders?cursor=${encodeURIComponent(page.nextCursor)}`} className="link-underline">Older orders</Link>}
      </div>
    </div>
  );
}
