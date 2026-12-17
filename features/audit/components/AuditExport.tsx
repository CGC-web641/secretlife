"use client";
import { useState } from "react";
import type { ActionResult } from "@/shared/action-result";
import { AUDIT_EXPORT_MAX_DAYS, type AuditExportDto, type AuditExportInput } from "@/shared/schemas/audit";

export type ExportAudit = (input: AuditExportInput) => Promise<ActionResult<AuditExportDto>>;

/** Downloads the audit log for a date range as CSV (the export itself is audited on the server). */
export function AuditExport({ exportCsv, defaultFrom, defaultTo }: { exportCsv: ExportAudit; defaultFrom: string; defaultTo: string }) {
  const [range, setRange] = useState({ from: defaultFrom, to: defaultTo });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  const run = async () => {
    setBusy(true);
    const result = await exportCsv(range);
    setBusy(false);
    if (!result.ok) return setNotice({ text: result.error.fieldErrors?.["to"]?.[0] ?? result.error.message, error: true });
    const url = URL.createObjectURL(new Blob([result.data.csv], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: result.data.fileName });
    link.click();
    URL.revokeObjectURL(url);
    const more = result.data.truncated ? " The range has more; export a shorter range for the rest." : "";
    setNotice({ text: `Exported ${result.data.rows} entries.${more}`, error: false });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void run(); }} className="card flex flex-wrap items-end gap-3 p-4" aria-label="Export the audit log">
      <div>
        <label htmlFor="audit-export-from" className="block text-sm font-medium">Export from</label>
        <input id="audit-export-from" type="date" required value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className="mt-1 rounded-lg border px-3 py-2 text-sm" />
      </div>
      <div>
        <label htmlFor="audit-export-to" className="block text-sm font-medium">to</label>
        <input id="audit-export-to" type="date" required value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className="mt-1 rounded-lg border px-3 py-2 text-sm" />
      </div>
      <button type="submit" className="abtn-light" disabled={busy}>{busy ? "Exporting…" : "Download CSV"}</button>
      <p className="w-full text-xs text-neutral-600">At most {AUDIT_EXPORT_MAX_DAYS} days per file. The export is recorded in the audit log.</p>
      <p role={notice?.error ? "alert" : "status"} className={`w-full text-sm ${notice?.error ? "text-red-700" : "text-emerald-800"}`}>{notice?.text ?? null}</p>
    </form>
  );
}
