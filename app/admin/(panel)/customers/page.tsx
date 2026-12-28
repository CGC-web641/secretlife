import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/admin";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { CUSTOMER_STATUSES } from "@/shared/schemas/admin-customers";

export const metadata: Metadata = { title: "Customers" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const DATE = new Intl.DateTimeFormat("en-LK", { timeZone: "Asia/Colombo", dateStyle: "medium" });
const one = (value: string | string[] | undefined): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);

export default async function CustomersPage({ searchParams }: Props) {
  await requireAdminPage(["owner"]);
  const params = await searchParams;
  const q = one(params["q"]);
  const status = one(params["status"]);
  const cursor = one(params["cursor"]);
  const filters = { ...(q ? { q } : {}), ...(status ? { status } : {}) };
  const page = await loadAsAdmin((container, rc) => container.customers.admin.search(rc, { ...filters, ...(cursor ? { cursor } : {}) }));
  return (
    <>
      <PageHeader title="Customers" subtitle="Customer accounts: search, view, ban, and handle data requests. Owners only." />
      <form method="get" className="card mb-4 flex flex-wrap items-end gap-3 p-4" aria-label="Search customers">
        <div className="min-w-60 flex-1">
          <label htmlFor="customer-q" className="block text-sm font-medium">Name or email</label>
          <input id="customer-q" name="q" type="search" defaultValue={q ?? ""} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="customer-status" className="block text-sm font-medium">Status</label>
          <select id="customer-status" name="status" defaultValue={status ?? ""} className="mt-1 rounded-lg border px-3 py-2 text-sm">
            <option value="">Any</option>
            {CUSTOMER_STATUSES.map((s) => <option key={s} value={s}>{s === "disabled" ? "banned" : s}</option>)}
          </select>
        </div>
        <button type="submit" className="abtn-dark">Search</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <caption className="sr-only">Customer accounts, newest first</caption>
          <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600">
            <tr><th scope="col" className="px-4 py-3">Name</th><th scope="col" className="px-4 py-3">Email</th><th scope="col" className="px-4 py-3">Status</th><th scope="col" className="px-4 py-3">Verified</th><th scope="col" className="px-4 py-3">Joined</th></tr>
          </thead>
          <tbody className="divide-y">
            {page.items.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-medium"><Link href={`/admin/customers/${c.id}`} className="hover:underline">{c.fullName}</Link></td>
                <td className="px-4 py-3">{c.email}</td>
                <td className="px-4 py-3">{c.status === "disabled" ? "banned" : c.status}</td>
                <td className="px-4 py-3">{c.verified ? "Yes" : "No"}</td>
                <td className="px-4 py-3 tabular-nums">{DATE.format(new Date(c.createdAt))}</td>
              </tr>
            ))}
            {page.items.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-neutral-600">No customers match.</td></tr>}
          </tbody>
        </table>
      </div>
      {page.nextCursor && <Link href={`?${new URLSearchParams({ ...filters, cursor: page.nextCursor }).toString()}`} className="abtn-light mt-4">Older accounts</Link>}
    </>
  );
}
