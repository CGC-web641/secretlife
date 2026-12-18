import { formatLkr } from "@/shared/format";
import type { DailySalesDto } from "@/shared/schemas/dashboard";

const DAY = new Intl.DateTimeFormat("en-LK", { timeZone: "UTC", day: "numeric", month: "short" });
const dayLabel = (iso: string): string => DAY.format(new Date(`${iso}T00:00:00Z`));

/**
 * Net sales per Colombo day. The bars are one image with a text label; the same figures are in a
 * table under "Show as table" for screen readers and anyone who prefers numbers.
 */
export function SalesChart({ days }: { days: readonly DailySalesDto[] }) {
  const max = Math.max(1, ...days.map((d) => d.cents));
  const total = days.reduce((a, d) => a + d.cents, 0);
  const label = `Net sales per day from ${dayLabel(days[0]?.date ?? "1970-01-01")} to ${dayLabel(days.at(-1)?.date ?? "1970-01-01")}, ${formatLkr(total)} in total. Exact figures are in the table below.`;
  return (
    <section aria-labelledby="sales-chart-title" className="card p-5">
      <div className="flex items-baseline justify-between"><h2 id="sales-chart-title" className="font-semibold">Sales by day</h2><span className="text-xs text-neutral-600">LKR, net of refunds</span></div>
      <div className="mt-6 flex h-48 items-end gap-1" role="img" aria-label={label}>
        {days.map((d) => (
          <div key={d.date} className="flex h-full flex-1 flex-col justify-end" title={`${dayLabel(d.date)}: ${formatLkr(d.cents)}`}>
            <div className="w-full rounded-t bg-neutral-800" style={{ height: `${Math.max(d.cents > 0 ? 2 : 0, (d.cents / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-neutral-600" aria-hidden><span>{dayLabel(days[0]?.date ?? "1970-01-01")}</span><span>{dayLabel(days.at(-1)?.date ?? "1970-01-01")}</span></div>
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-10 cursor-pointer items-center">Show as table</summary>
        <table className="mt-2 w-full text-sm">
          <caption className="sr-only">Net sales by day</caption>
          <thead><tr className="text-left text-xs text-neutral-600"><th scope="col" className="py-1">Day</th><th scope="col" className="py-1 text-right">Net sales</th></tr></thead>
          <tbody>{days.map((d) => <tr key={d.date}><th scope="row" className="py-1 text-left font-normal">{dayLabel(d.date)}</th><td className="py-1 text-right tabular-nums">{formatLkr(d.cents)}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}
