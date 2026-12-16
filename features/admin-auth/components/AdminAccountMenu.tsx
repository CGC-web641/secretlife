import Link from "next/link";
import { Clock, FileClock, LogOut, Mail, Settings, ShieldCheck, Users } from "lucide-react";

/** The signed-in staff member in the admin header, with security, staff, messages, settings, jobs and the audit log (owner) and sign out. */
export function AdminAccountMenu({ name, role, logoutAction }: { name: string; role: "owner" | "designer"; logoutAction: () => Promise<void> }) {
  const initials = name.split(/\s+/).map((part) => part[0] ?? "").join("").slice(0, 2).toUpperCase();
  return (
    <div className="flex flex-wrap items-center gap-1">
      <div className="mr-2 flex items-center gap-2">
        <div aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-blush-soft text-xs font-semibold text-blush-deep">{initials}</div>
        <span className="text-sm">{name} <span className="text-neutral-600">({role})</span></span>
      </div>
      <Link href="/admin/settings/security" className="abtn-light"><ShieldCheck size={16} aria-hidden /> Security</Link>
      {role === "owner" && (
        <>
          <Link href="/admin/settings/users" className="abtn-light"><Users size={16} aria-hidden /> Staff</Link>
          <Link href="/admin/messages" className="abtn-light"><Mail size={16} aria-hidden /> Messages</Link>
          <Link href="/admin/settings" className="abtn-light"><Settings size={16} aria-hidden /> Settings</Link>
          <Link href="/admin/settings/jobs" className="abtn-light"><Clock size={16} aria-hidden /> Jobs</Link>
          <Link href="/admin/settings/audit" className="abtn-light"><FileClock size={16} aria-hidden /> Audit log</Link>
        </>
      )}
      <form action={logoutAction}>
        <button type="submit" className="abtn-light"><LogOut size={16} aria-hidden /> Sign out</button>
      </form>
    </div>
  );
}
