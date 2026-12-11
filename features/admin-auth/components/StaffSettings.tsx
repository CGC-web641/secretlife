"use client";
import { useActionState } from "react";
import { formatDateTime } from "@/lib/format";
import { Field, FormAlert, FormNotice, SubmitButton, type FormAction } from "@/components/ui/form-parts";

export interface SessionRow {
  readonly id: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly current: boolean;
}

export interface StaffRow {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: "owner" | "designer";
  readonly status: "invited" | "active" | "disabled";
  readonly totpEnabled: boolean;
  readonly lastLoginAt: string | null;
}

function RowAction({ action, fields, label, confirmText }: { action: FormAction; fields: Record<string, string>; label: string; confirmText?: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} onSubmit={(e) => { if (confirmText && !window.confirm(confirmText)) e.preventDefault(); }}>
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <button type="submit" disabled={pending} className="abtn-light">{label}</button>
      {state && !state.ok && <p role="alert" className="mt-1 text-xs text-red-700">{state.error.message}</p>}
    </form>
  );
}

/** "Security" settings: the signed-in staff member's sessions. */
export function SessionsList({ sessions, revokeAction, logoutAllAction }: { sessions: readonly SessionRow[]; revokeAction: FormAction; logoutAllAction: FormAction }) {
  return (
    <section className="card p-5" aria-labelledby="sessions-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="sessions-title" className="font-semibold">Where you&apos;re signed in</h2>
        <RowAction action={logoutAllAction} fields={{}} label="Sign out everywhere" confirmText="Sign out on every device, including this one?" />
      </div>
      <ul className="mt-4 divide-y">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div>
              <p className="font-medium">{s.userAgent ?? "Unknown browser"}{s.current && <span className="ml-2 rounded bg-sage/20 px-1.5 py-0.5 text-xs">This browser</span>}</p>
              <p className="text-neutral-600">Signed in {formatDateTime(s.createdAt)} · last active {formatDateTime(s.lastSeenAt)}{s.ip ? ` · ${s.ip}` : ""}</p>
            </div>
            {!s.current && <RowAction action={revokeAction} fields={{ sessionId: s.id }} label="Sign out" />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Owner-only staff list: invite, change role, disable. */
export function StaffManager({ staff, currentUserId, inviteAction, roleAction, disableAction }: {
  staff: readonly StaffRow[]; currentUserId: string; inviteAction: FormAction; roleAction: FormAction; disableAction: FormAction;
}) {
  const [state, formAction, pending] = useActionState(inviteAction, null);
  return (
    <div className="space-y-6">
      <section className="card p-5" aria-labelledby="staff-title">
        <h2 id="staff-title" className="font-semibold">Staff</h2>
        <ul className="mt-4 divide-y">
          {staff.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-medium">{u.name}{u.id === currentUserId && <span className="ml-2 text-xs text-neutral-600">(you)</span>}</p>
                <p className="text-neutral-600">{u.email} · {u.role} · {u.status}{u.status === "active" && !u.totpEnabled ? " · 2FA not set up" : ""}</p>
              </div>
              {u.status !== "disabled" && (
                <div className="flex flex-wrap gap-2">
                  <RowAction action={roleAction} fields={{ userId: u.id, role: u.role === "owner" ? "designer" : "owner" }}
                    label={u.role === "owner" ? "Make designer" : "Make owner"} confirmText={`Change ${u.name}'s role? They will be signed out.`} />
                  <RowAction action={disableAction} fields={{ userId: u.id }} label="Disable"
                    confirmText={`Disable ${u.name}? They will be signed out and can't sign in again.`} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="card p-5" aria-labelledby="invite-title">
        <h2 id="invite-title" className="font-semibold">Invite a staff member</h2>
        <form action={formAction} className="mt-4 grid gap-4 sm:max-w-md" noValidate>
          {state?.ok && <FormNotice>Invite sent. The link works for 48 hours.</FormNotice>}
          <FormAlert state={state} />
          <Field name="name" label="Name" autoComplete="off" state={state} />
          <Field name="email" label="Email" type="email" autoComplete="off" state={state} />
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Role</legend>
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="role" value="designer" defaultChecked /> Designer: orders and proofs</label>
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="role" value="owner" /> Owner: everything, including staff and settings</label>
          </fieldset>
          <SubmitButton pending={pending}>Send invite</SubmitButton>
        </form>
      </section>
    </div>
  );
}
