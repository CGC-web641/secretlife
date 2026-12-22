"use client";
import { ORDER_PHOTO_DAYS } from "@/shared/retention";
import Link from "next/link";
import { useState } from "react";
import type { SettingsValues } from "@/shared/schemas/settings";
import { CheckField, SectionCard, TextField, useSectionSave, type SaveSettingsSection } from "./parts";

type Props = { readonly values: SettingsValues; readonly save: SaveSettingsSection };

/** One courier per line: "Name" or "Name | https://…{tracking}…". */
export function couriersToText(couriers: readonly string[], urls: Readonly<Record<string, string>>): string {
  return couriers.map((name) => (urls[name] ? `${name} | ${urls[name]}` : name)).join("\n");
}

export function textToCouriers(text: string): { couriers: string[]; courier_tracking_urls: Record<string, string> } {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const couriers: string[] = [];
  const urls: Record<string, string> = {};
  for (const line of lines) {
    const [name = "", url = ""] = line.split("|").map((part) => part.trim());
    couriers.push(name);
    if (url) urls[name] = url;
  }
  return { couriers, courier_tracking_urls: urls };
}

export function StudioSection({ values, save }: Props) {
  const { busy, errors, notice, submit } = useSectionSave("studio", save);
  const [revisions, setRevisions] = useState(String(values.free_revisions));
  const [retention, setRetention] = useState(String(values.retention_days_photos));
  const [couriers, setCouriers] = useState(couriersToText(values.couriers, values.courier_tracking_urls));
  const onSubmit = () => void submit({ free_revisions: Number(revisions), retention_days_photos: Number(retention), ...textToCouriers(couriers) });
  const courierError = errors["couriers"]?.[0] ?? errors["courier_tracking_urls"]?.[0];
  return (
    <SectionCard id="studio" title="Studio" description="Proof revisions, how long customers' photos are kept, and the couriers you ship with." busy={busy} notice={notice} onSubmit={onSubmit}>
      <TextField label="Free proof revisions" type="number" min={0} max={20} value={revisions} onChange={(e) => setRevisions(e.target.value)} hint="Change requests beyond this show a fee warning and alert you." error={errors["free_revisions"]?.[0]} />
      <TextField label="Keep photos after shipping (days)" type="number" min={7} max={ORDER_PHOTO_DAYS} value={retention} onChange={(e) => setRetention(e.target.value)} hint={`Photos and proofs are deleted automatically after this; bank slips are kept for a year. ${ORDER_PHOTO_DAYS} days at most, as the privacy policy promises.`} error={errors["retention_days_photos"]?.[0]} />
      <div>
        <label htmlFor="studio-couriers" className="block text-sm font-medium">Couriers</label>
        <textarea id="studio-couriers" rows={6} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" value={couriers} onChange={(e) => setCouriers(e.target.value)}
          aria-describedby="studio-couriers-hint studio-couriers-error" aria-invalid={courierError ? true : undefined} />
        <p id="studio-couriers-hint" className="mt-1 text-xs text-neutral-600">One per line. Add a tracking page after a bar: <code>Domex | https://domex.lk/track?no={"{tracking}"}</code></p>
        <p id="studio-couriers-error" className="mt-1 text-xs text-red-700">{courierError ?? null}</p>
      </div>
    </SectionCard>
  );
}

export function NotificationsSection({ values, save, alertEmailConfigured }: Props & { readonly alertEmailConfigured: boolean }) {
  const { busy, errors, notice, submit } = useSectionSave("notifications", save);
  const [quiet, setQuiet] = useState(values.quiet_hours_enabled);
  const [limit, setLimit] = useState(String(values.campaign_daily_limit));
  return (
    <SectionCard id="notifications" title="Notifications" description="When customer emails go out, and where your alerts are sent." busy={busy} notice={notice} onSubmit={() => void submit({ quiet_hours_enabled: quiet, campaign_daily_limit: limit })}>
      <CheckField label="Quiet hours" hint="Hold customer emails sent between 10 pm and 7 am (Sri Lanka time) until 7 am. Payment and order-received emails always go at once." checked={quiet} onChange={setQuiet} />
      <TextField label="Marketing emails per day" type="number" min={1} required value={limit} onChange={(e) => setLimit(e.target.value)} error={errors["campaign_daily_limit"]?.[0]} hint="Special-offer and new-arrival emails. Keep it well under your email provider's daily limit: sign-in codes and order emails use the same allowance." />
      <p className="text-sm">
        Owner alerts: <strong>{alertEmailConfigured ? "sent to the alert address set for this site" : "not set up"}</strong>.{" "}
        <span className="text-neutral-600">The alert address is part of the site&apos;s configuration (ADMIN_ALERT_EMAIL); ask your developer to change it.</span>
      </p>
      <p className="text-sm"><Link href="/admin/messages" className="underline">Open the message log</Link></p>
    </SectionCard>
  );
}

const SECURITY_LINKS = [
  ["/admin/settings/security", "Your sign-in and sessions"],
  ["/admin/settings/users", "Staff accounts"],
  ["/admin/settings/audit", "Audit log"],
  ["/admin/settings/jobs", "Scheduled jobs"],
  ["/admin/messages", "Message log"],
] as const;

/** Site security switches, then links to the sign-in, staff and audit pages. */
export function SecuritySection({ values, save }: { values: SettingsValues; save: SaveSettingsSection }) {
  const { busy, notice, submit } = useSectionSave("security", save);
  const [enforce, setEnforce] = useState(values.csp_enforce);
  return (
    <SectionCard id="security" title="Security" busy={busy} notice={notice} onSubmit={() => void submit({ csp_enforce: enforce })}
      description="The Content Security Policy blocks scripts and connections the site doesn't use. Leave it in report-only mode until a week of reports shows nothing unexpected, then enforce it.">
      <CheckField label="Enforce the Content Security Policy" hint="Off: violations are only reported. On: the browser blocks them." checked={enforce} onChange={setEnforce} />
      <ul className="space-y-1 text-sm">
        {SECURITY_LINKS.map(([href, label]) => <li key={href}><Link href={href} className="inline-flex min-h-10 items-center underline">{label}</Link></li>)}
      </ul>
    </SectionCard>
  );
}
