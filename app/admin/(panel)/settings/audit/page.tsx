import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/admin";
import { AuditExport, AuditFilters, AuditLogTable, type AuditFilterValues } from "@/features/audit";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { ValidationError } from "@/server/lib/errors";
import { addDays, colomboDate } from "@/shared/colombo-date";
import type { AuditPageDto } from "@/shared/schemas/audit";
import { exportAuditAction } from "../actions";

export const metadata: Metadata = { title: "Audit log" };

const FILTER_KEYS = ["actorType", "actorId", "action", "entityType", "entityId", "from", "to"] as const;
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The filters present in the URL (one value each; anything else is ignored). */
function filtersFrom(params: Record<string, string | string[] | undefined>): AuditFilterValues {
  return Object.fromEntries(FILTER_KEYS.flatMap((key) => (typeof params[key] === "string" && params[key] !== "" ? [[key, params[key]]] : [])));
}

export default async function AuditLogPage({ searchParams }: Props) {
  await requireAdminPage(["owner"]);
  const params = await searchParams;
  const filters = filtersFrom(params);
  const cursor = typeof params["cursor"] === "string" ? params["cursor"] : undefined;
  let page: AuditPageDto = { items: [], nextCursor: null };
  let problem: string | null = null;
  try {
    page = await loadAsAdmin((container, rc) => container.audit.viewer.list(rc, { ...filters, ...(cursor ? { cursor } : {}) }));
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    problem = error.message;
  }
  const today = colomboDate(new Date());
  const older = page.nextCursor ? `?${new URLSearchParams({ ...filters, cursor: page.nextCursor }).toString()}` : null;
  return (
    <>
      <PageHeader title="Audit log" subtitle="Every change made in the shop: who, what and when. Entries can't be edited or deleted. Owners only." />
      <div className="space-y-4">
        <AuditFilters values={filters} />
        {problem && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{problem}</p>}
        <AuditLogTable items={page.items} />
        <div className="flex gap-2">
          {cursor && <Link href={`?${new URLSearchParams(filters).toString()}`} className="abtn-light">Newest</Link>}
          {older && <Link href={older} className="abtn-light">Older entries</Link>}
        </div>
        <AuditExport exportCsv={exportAuditAction} defaultFrom={addDays(today, -29)} defaultTo={today} />
      </div>
    </>
  );
}
