"use client";
import { useState } from "react";
import type { ActionResult } from "@/shared/action-result";
import type { ImageLibraryItemDto } from "@/shared/catalog";
import { CAMPAIGN_INFO, type CampaignContent, type CampaignDto, type MarketingOverviewDto, type SendCampaignInput, type StopCampaignInput } from "@/shared/schemas/marketing";
import { CampaignForm } from "./CampaignForm";

export interface CampaignActions {
  readonly test: (input: CampaignContent) => Promise<ActionResult<void>>;
  readonly send: (input: SendCampaignInput) => Promise<ActionResult<CampaignDto>>;
  readonly stop: (input: StopCampaignInput) => Promise<ActionResult<CampaignDto>>;
}
type CampaignsAreaProps = {
  readonly overview: MarketingOverviewDto;
  readonly library: readonly ImageLibraryItemDto[];
  /** Adds a new image to the library. */
  readonly imageUpload: React.ReactNode;
  readonly actions: CampaignActions;
};

/** Admin → Emails: write a campaign, and follow the ones already sent. */
export function CampaignsArea({ overview, library, imageUpload, actions }: CampaignsAreaProps) {
  const [campaigns, setCampaigns] = useState(overview.campaigns);
  const { audience, subscribers, dailyLimit } = overview;
  const update = (c: CampaignDto) => setCampaigns((list) => (list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [c, ...list]));
  return (
    <div className="space-y-6">
      <p className="card p-4 text-sm"><strong>{audience}</strong> {audience === 1 ? "person gets" : "people get"} your emails: {subscribers} from the Subscribe form and {audience - subscribers} who ticked marketing emails on their account. Up to {dailyLimit} go out per day; change that in <a href="/admin/settings#notifications" className="underline">Settings</a>.</p>
      <CampaignForm audience={audience} dailyLimit={dailyLimit} library={library} imageUpload={imageUpload} test={actions.test} send={actions.send} onSent={update} />
      <section aria-labelledby="sent-emails" className="card p-5">
        <h2 id="sent-emails" className="text-lg font-semibold">Sent emails</h2>
        {campaigns.length === 0
          ? <p className="mt-2 text-sm text-neutral-600">Nothing sent yet.</p>
          : <ul className="mt-3 divide-y">{campaigns.map((c) => <CampaignRow key={c.id} campaign={c} stop={actions.stop} onStopped={update} />)}</ul>}
      </section>
    </div>
  );
}

const day = new Intl.DateTimeFormat("en-LK", { timeZone: "Asia/Colombo", dateStyle: "medium", timeStyle: "short" });

function CampaignRow({ campaign: c, stop, onStopped }: { campaign: CampaignDto; stop: CampaignActions["stop"]; onStopped: (c: CampaignDto) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onStop = async () => {
    setBusy(true);
    const result = await stop({ id: c.id });
    setBusy(false);
    if (result.ok) onStopped(result.data);
    else setError(result.error.message);
  };
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium">{c.subject}</p>
        <p className="text-xs text-neutral-600">{CAMPAIGN_INFO[c.kind].label} · {day.format(new Date(c.createdAt))}</p>
      </div>
      <p>{c.sent} of {c.recipients} sent{c.stopped ? " · stopped" : ""}</p>
      {!c.stopped && c.sent < c.recipients && <button type="button" className="abtn-light" disabled={busy} onClick={() => void onStop()} aria-label={`Stop sending ${c.subject}`}>Stop</button>}
      <p role="alert" className="w-full text-xs text-red-700 empty:hidden">{error}</p>
    </li>
  );
}
