import type { Metadata } from "next";
import { sizeGuides } from "@/lib/data";

export const metadata: Metadata = { title: "Size Guide", description: "Find your perfect fit with the Secret Life size guide.", alternates: { canonical: "/size-guide" } };

export default function SizeGuidePage() {
  return (
    <section className="mx-auto max-w-4xl px-4 py-14 md:px-8">
      <h1 className="h-display text-center text-2xl md:text-3xl">Size Guide</h1>
      <p className="mt-3 text-center text-sm text-neutral-600">All measurements are body measurements in inches.</p>
      {sizeGuides.map((g) => (
        <div key={g.id} className="mt-12">
          <h2 className="eyebrow text-ink mb-4">{g.name}</h2>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b text-left text-[11px] uppercase tracking-[0.15em] text-neutral-500"><th className="py-3 pr-4">Size</th>{g.columns.map((c) => <th key={c} className="py-3 pr-4">{c}</th>)}</tr></thead>
            <tbody>{g.rows.map((r) => <tr key={r.size} className="border-b"><td className="py-3 pr-4 font-medium">{r.size}</td>{r.values.map((v, i) => <td key={i} className="py-3 pr-4">{v}</td>)}</tr>)}</tbody>
          </table></div>
        </div>
      ))}
    </section>
  );
}
