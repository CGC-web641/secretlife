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

/** Ban (with a reason) or lift a ban: a banned customer can't sign in, order or review; their reviews are hidden. */
function BanControl({ status, banReason, busy, onChange }: {
  readonly status: AdminCustomerRowDto["status"];
  readonly banReason: string | null;
  readonly busy: boolean;
  readonly onChange: (disabled: boolean, reason?: string) => void;
}) {
  const [reason, setReason] = useState("");
  if (status === "disabled") {
    return (
      <div className="space-y-2 rounded-lg border border-blush/40 bg-blush-soft p-3">
        <p className="text-sm font-medium text-blush-deep">This customer is banned.</p>
        {banReason && <p className="text-sm"><span className="text-neutral-600">Reason:</span> {banReason}</p>}
        <button type="button" className="abtn-light" disabled={busy} onClick={() => onChange(false)}>Lift ban</button>
      </div>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); onChange(true, reason); }} className="space-y-2">
      <label htmlFor="ban-reason" className="block text-sm font-medium">Ban this customer</label>
      <p id="ban-reason-help" className="text-xs text-neutral-600">They are signed out everywhere and can&apos;t sign in, order or review. Their reviews are hidden from the shop. Their email can&apos;t be used to sign up again. Only staff see the reason.</p>
      <textarea id="ban-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={2} required minLength={3}
        aria-describedby="ban-reason-help" placeholder="Why? For example: abusive messages to staff" className="w-full rounded-lg border px-3 py-2 text-sm" />
      <button type="submit" className="abtn-dark" disabled={busy || reason.trim().length < 3}>Ban customer</button>
    </form>
  );
}

/** Ban/unban, data export and erasure for one account. Every action is audited on the server. */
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
  const [banReason, setBanReason] = useState(customer.banReason);
  const setBanned = (disabled: boolean, reason?: string) => run(() => actions.setDisabled({ customerId: customer.id, disabled, ...(reason ? { reason } : {}) }), (row) => {
    setStatus(row.status);
    setBanReason(row.banReason);
    return row.status === "disabled" ? "Customer banned. They are signed out everywhere and their reviews are hidden." : "Ban lifted. They can sign in again and their reviews are back.";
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
      <BanControl status={status} banReason={banReason} busy={busy} onChange={(disabled, reason) => void setBanned(disabled, reason)} />
      <div className="flex flex-wrap gap-2">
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
