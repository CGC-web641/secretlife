"use client";
import Link from "next/link";
import type { SettingsValues, SettingsViewDto } from "@/shared/schemas/settings";
import type { ImageLibraryItemDto } from "@/shared/catalog";
import { HomeSection } from "./HomeSection";
import type { SaveSettingsSection } from "./parts";
import { CheckoutSection, StoreSection } from "./SettingsSections";
import { NotificationsSection, SecuritySection, StudioSection } from "./StudioSections";

const JUMP = [["store", "Store"], ["home", "Home page"], ["checkout", "Checkout"], ["studio", "Studio"], ["notifications", "Notifications"], ["security", "Security"]] as const;

/** The owner's settings: every section editable. `view` must be the owner's edit view (all keys). */
export function SettingsArea({ view, library, imageUpload, save }: { view: SettingsViewDto; library: readonly ImageLibraryItemDto[]; imageUpload: React.ReactNode; save: SaveSettingsSection }) {
  // The edit view always carries every key (`StoreSettingsService.editView`).
  const values = view.values as SettingsValues;
  return (
    <div className="space-y-6">
      <nav aria-label="Settings sections" className="flex flex-wrap gap-2">
        {JUMP.map(([id, label]) => <a key={id} href={`#${id}`} className="abtn-light">{label}</a>)}
      </nav>
      <StoreSection values={values} save={save} />
      <HomeSection values={values} library={library} imageUpload={imageUpload} save={save} />
      <CheckoutSection values={values} save={save} />
      <StudioSection values={values} save={save} />
      <NotificationsSection values={values} save={save} alertEmailConfigured={view.info.alertEmailConfigured} />
      <SecuritySection values={values} save={save} />
    </div>
  );
}

/** What a designer sees: the studio rules, read-only. */
export function StudioSettingsSummary({ view, stepLabels }: { view: SettingsViewDto; stepLabels: Readonly<Record<string, string>> }) {
  const { free_revisions, retention_days_photos, couriers } = view.values;
  return (
    <section aria-labelledby="studio-summary" className="card p-5">
      <h2 id="studio-summary" className="text-lg font-semibold">Studio</h2>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-neutral-600">Free proof revisions</dt><dd className="font-medium">{free_revisions ?? "—"}</dd></div>
        <div><dt className="text-neutral-600">Photos kept after shipping</dt><dd className="font-medium">{retention_days_photos ?? "—"} days</dd></div>
        <div><dt className="text-neutral-600">Couriers</dt><dd className="font-medium">{couriers?.join(", ") ?? "—"}</dd></div>
        <div><dt className="text-neutral-600">Production checklist</dt><dd className="font-medium">{view.info.productionChecklist.map((s) => stepLabels[s] ?? s).join(" → ")}</dd></div>
      </dl>
      <p className="mt-4 text-sm text-neutral-600">Only the owner can change these. <Link href="/admin/settings/security" className="underline">Your sign-in and sessions</Link></p>
    </section>
  );
}
