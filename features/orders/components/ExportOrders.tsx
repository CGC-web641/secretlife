"use client";
import { useId, useState } from "react";
import { FileDown } from "lucide-react";
import type { OrderActionSet } from "../order-actions";
import { useOrderAction } from "./useOrderAction";

/** Owner: download the orders placed between two dates as CSV (built on the server, escaped there). */
export function ExportOrders({ actions, today }: { actions: OrderActionSet; today: string }) {
  const id = useId();
  const runner = useOrderAction(() => undefined);
  const [range, setRange] = useState({ from: `${today.slice(0, 8)}01`, to: today });
  const [done, setDone] = useState<string | null>(null);

  const save = (fileName: string, csv: string, rows: number) => {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    setDone(`Exported ${rows} order${rows === 1 ? "" : "s"}.`);
  };

  return (
    <form className="flex flex-wrap items-end gap-2" aria-label="Export orders" onSubmit={(e) => { e.preventDefault(); setDone(null); void runner.run(() => actions.exportCsv(range), (r) => save(r.fileName, r.csv, r.rows)); }}>
      <label className="text-xs" htmlFor={`${id}-from`}>From<input id={`${id}-from`} type="date" className="input mt-1" value={range.from} required onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
      <label className="text-xs" htmlFor={`${id}-to`}>To<input id={`${id}-to`} type="date" className="input mt-1" value={range.to} required onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
      <button type="submit" className="abtn-light" disabled={runner.busy}><FileDown size={15} /> Export CSV</button>
      <p aria-live="polite" role={runner.error ? "alert" : undefined} className={`w-full text-sm ${runner.error ? "text-blush-deep" : "text-neutral-700"}`}>{runner.error ?? done}</p>
    </form>
  );
}
