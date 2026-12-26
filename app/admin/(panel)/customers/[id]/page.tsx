import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/admin";
import { CustomerActions } from "@/features/customers-admin";
import { formatLkr } from "@/shared/format";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { NotFoundError, ValidationError } from "@/server/lib/errors";
import type { AdminCustomerDetailDto } from "@/shared/schemas/admin-customers";
import { deleteCustomerAction, exportCustomerDataAction, setCustomerDisabledAction } from "../actions";

export const metadata: Metadata = { title: "Customer" };

type Props = { params: Promise<{ id: string }> };
const DATE = new Intl.DateTimeFormat("en-LK", { timeZone: "Asia/Colombo", dateStyle: "medium" });
const ACTIONS = { setDisabled: setCustomerDisabledAction, exportData: exportCustomerDataAction, deleteAccount: deleteCustomerAction };

async function load(id: string): Promise<AdminCustomerDetailDto> {
  try {
    return await loadAsAdmin((container, rc) => container.customers.admin.get(rc, { customerId: id }));
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ValidationError) notFound();
    throw error;
  }
}

export default async function CustomerPage({ params }: Props) {
  await requireAdminPage(["owner"]);
  const customer = await load((await params).id);
  return (
    <>
      <PageHeader title={customer.fullName} subtitle={customer.email} actions={<Link href="/admin/customers" className="abtn-light">All customers</Link>} />
      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <div className="space-y-6 xl:col-span-2">
          <section aria-labelledby="customer-orders" className="card overflow-x-auto">
            <h2 id="customer-orders" className="p-5 text-lg font-semibold">Orders</h2>
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600"><tr><th scope="col" className="px-5 py-3">Order</th><th scope="col" className="px-5 py-3">Placed</th><th scope="col" className="px-5 py-3">Stage</th><th scope="col" className="px-5 py-3">Payment</th><th scope="col" className="px-5 py-3 text-right">Total</th></tr></thead>
              <tbody className="divide-y">
                {customer.orders.map((o) => (
                  <tr key={o.number}>
                    <td className="px-5 py-3 font-medium">#{o.number}</td>
                    <td className="px-5 py-3 tabular-nums">{DATE.format(new Date(o.placedAt))}</td>
                    <td className="px-5 py-3">{o.stage}</td>
                    <td className="px-5 py-3">{o.paymentMethod} · {o.paymentStatus}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{formatLkr(o.totalCents)}</td>
                  </tr>
                ))}
                {customer.orders.length === 0 && <tr><td colSpan={5} className="px-5 py-6 text-center text-neutral-600">No orders yet.</td></tr>}
              </tbody>
            </table>
          </section>
          <CustomerActions customer={customer} actions={ACTIONS} />
        </div>
        <section aria-labelledby="customer-account" className="card space-y-3 p-5 text-sm">
          <h2 id="customer-account" className="text-lg font-semibold">Account</h2>
          <dl className="space-y-2">
            <div><dt className="text-neutral-600">Status</dt><dd className="font-medium">{customer.status === "disabled" ? "banned" : customer.status}{customer.verified ? " · email verified" : " · email not verified"}</dd></div>
            <div><dt className="text-neutral-600">Joined</dt><dd>{DATE.format(new Date(customer.createdAt))}</dd></div>
            <div><dt className="text-neutral-600">Last sign-in</dt><dd>{customer.lastLoginAt ? DATE.format(new Date(customer.lastLoginAt)) : "Never"}</dd></div>
            <div><dt className="text-neutral-600">Terms accepted</dt><dd>Version {customer.termsVersion} on {DATE.format(new Date(customer.termsAcceptedAt))} · privacy {customer.privacyVersion}</dd></div>
            <div><dt className="text-neutral-600">Marketing emails</dt><dd>{customer.marketingConsent ? "Opted in" : "Not opted in"}</dd></div>
          </dl>
          <h3 className="pt-2 font-semibold">Saved addresses</h3>
          <ul className="space-y-1">{customer.addresses.map((a, i) => <li key={i}>{a.label ?? "Address"}: {a.city}, {a.district}{a.isDefault ? " (default)" : ""}</li>)}</ul>
          {customer.addresses.length === 0 && <p className="text-neutral-600">None.</p>}
          <h3 className="pt-2 font-semibold">Consent history</h3>
          <ul className="space-y-1">{customer.consents.map((c, i) => <li key={i}>{c.purpose} v{c.version}: given {DATE.format(new Date(c.grantedAt))}{c.withdrawnAt ? `, withdrawn ${DATE.format(new Date(c.withdrawnAt))}` : ""}</li>)}</ul>
          {customer.consents.length === 0 && <p className="text-neutral-600">None recorded.</p>}
        </section>
      </div>
    </>
  );
}
