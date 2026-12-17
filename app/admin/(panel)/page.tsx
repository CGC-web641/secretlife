import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { DashboardView } from "@/features/dashboard";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { ValidationError } from "@/server/lib/errors";
import type { DashboardOverviewDto, SecurityTotalsDto } from "@/shared/schemas/dashboard";

export const metadata: Metadata = { title: "Overview" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** `range`, `from` and `to` from the URL; the service validates them. */
function periodFrom(params: Record<string, string | string[] | undefined>): Record<string, string> {
  return Object.fromEntries((["range", "from", "to"] as const).flatMap((key) => (typeof params[key] === "string" && params[key] !== "" ? [[key, params[key]]] : [])));
}

const overview = (input: Record<string, string>): Promise<DashboardOverviewDto> => loadAsAdmin((container, rc) => container.dashboard.overview.overview(rc, input));
const securityTotals = (): Promise<SecurityTotalsDto> => loadAsAdmin((container, rc) => container.security.counters.totals(rc));

export default async function OverviewPage({ searchParams }: Props) {
  const admin = await requireAdminPage();
  let problem: string | null = null;
  let data: DashboardOverviewDto;
  try {
    data = await overview(periodFrom(await searchParams));
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    problem = "That period isn't valid, so the last 7 days are shown.";
    data = await overview({});
  }
  return (
    <>
      <PageHeader title={`Hello, ${admin.name.split(/\s+/)[0] ?? admin.name}`} subtitle="Here's what's happening in the studio." />
      {problem && <p role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{problem}</p>}
      <DashboardView data={data} security={await securityTotals()} />
    </>
  );
}
