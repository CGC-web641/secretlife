"use client";
import { useState } from "react";
import type { ActionResult } from "@/shared/action-result";
import type { AdminCustomerRowDto, AdminDeleteCustomerInput, SetCustomerDisabledInput, AdminCustomerIdInput } from "@/shared/schemas/admin-customers";

export interface CustomerActionSet {
  setDisabled(input: SetCustomerDisabledInput): Promise<ActionResult<AdminCustomerRowDto>>;
  exportData(input: AdminCustomerIdInput): Promise<ActionResult<Record<string, unknown>>>;
  deleteAccount(input: AdminDeleteCustomerInput): Promise<ActionResult<null>>;
}

type Notice = { readonly text: string; readonly error: boolean } | null;

/** Disable/enable, data export and erasure for one account. Every action is audited on the server. */
export function CustomerActions({ customer, actions }: { customer: AdminCustomerRowDto; actions: CustomerActionSet }) {
  const [status, setStatus] = useState(customer.status);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const deleted = status === "deleted";

  const run = async <T,>(work: () => Promise<ActionResult<T>>, done: (data: T) => string): Promise<void> => {
    setBusy(true);
    const result = await work();
    setBusy(false);
    setNotice(result.ok ? { text: done(result.data), error: false } : { text: result.error.message, error: true });
  };
  const toggle = () => run(() => actions.setDisabled({ customerId: customer.id, disabled: status === "active" }), (row) => {
    setStatus(row.status);
    return row.status === "disabled" ? "Account disabled. The customer is signed out everywhere." : "Account enabled.";
  });
  const download = () => run(() => actions.exportData({ customerId: customer.id }), (data) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: `customer-${customer.id}.json` }).click();
    URL.revokeObjectURL(url);
    return "Export downloaded. Send it to the customer through a secure channel.";
  });
  const erase = async (): Promise<void> => {
    if (confirm !== "DELETE") return;
    await run(() => actions.deleteAccount({ customerId: customer.id, confirm }), () => {
      setStatus("deleted");
      return "Account deleted. Orders are kept for accounting without personal details.";
    });
  };

  if (deleted) return <p className="card p-5 text-sm text-neutral-600">This account was deleted. Its orders remain without personal details.</p>;
  return (
    <section aria-labelledby="customer-actions" className="card space-y-4 p-5">
      <h2 id="customer-actions" className="text-lg font-semibold">Account actions</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="abtn-light" disabled={busy} onClick={() => void toggle()}>{status === "active" ? "Disable account" : "Enable account"}</button>
        <button type="button" className="abtn-light" disabled={busy} onClick={() => void download()}>Export data (JSON)</button>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void erase(); }} className="space-y-2 border-t pt-4">
        <p className="text-sm">Delete this account only on the customer&apos;s verified request. Orders that aren&apos;t finished block deletion.</p>
        <label htmlFor="confirm-delete" className="block text-sm font-medium">Type DELETE to confirm</label>
        <input id="confirm-delete" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="w-48 rounded-lg border px-3 py-2 text-sm" />
        <div><button type="submit" className="abtn-dark" disabled={busy || confirm !== "DELETE"}>Delete account</button></div>
      </form>
      <p role={notice?.error ? "alert" : "status"} className={`text-sm ${notice?.error ? "text-red-700" : "text-emerald-800"}`}>{notice?.text ?? null}</p>
    </section>
  );
}
