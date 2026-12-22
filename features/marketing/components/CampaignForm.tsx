"use client";
import Image from "next/image";
import { useId, useState } from "react";
import type { ActionResult, FieldErrors } from "@/shared/action-result";
import type { ImageLibraryItemDto } from "@/shared/catalog";
import { CAMPAIGN_INFO, CAMPAIGN_KINDS, CampaignContent, type CampaignDto, type CampaignKind, type SendCampaignInput } from "@/shared/schemas/marketing";

type CampaignFormProps = {
  readonly audience: number;
  readonly dailyLimit: number;
  readonly library: readonly ImageLibraryItemDto[];
  readonly imageUpload: React.ReactNode;
  readonly test: (input: CampaignContent) => Promise<ActionResult<void>>;
  readonly send: (input: SendCampaignInput) => Promise<ActionResult<CampaignDto>>;
  readonly onSent: (campaign: CampaignDto) => void;
};

const draft = (kind: CampaignKind): CampaignContent => {
  const { subject, heading, buttonLabel } = CAMPAIGN_INFO[kind];
  return { kind, subject, heading, body: "", buttonLabel, imageUploadId: null };
};

/** Field errors by name, checked with the same schema the server uses. */
function check(content: CampaignContent): FieldErrors {
  const result = CampaignContent.safeParse(content);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((issue) => [String(issue.path[0]), [issue.message]]));
}

/** Write a special-offer or new-arrival email, send yourself a copy, then send it to everyone. */
export function CampaignForm({ audience, dailyLimit, library, imageUpload, test, send, onSent }: CampaignFormProps) {
  const [content, setContent] = useState(() => draft("special_offers"));
  // One id per written email: pressing Send twice can't send it twice.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<{ readonly text: string; readonly error: boolean } | null>(null);

  const change = (next: Partial<CampaignContent>) => {
    setContent({ ...content, ...next });
    setConfirming(false);
  };
  const valid = () => {
    const found = check(content);
    setErrors(found);
    setNotice(Object.keys(found).length > 0 ? { text: "Please fix the fields marked above.", error: true } : null);
    return Object.keys(found).length === 0;
  };
  const run = async <T,>(work: () => Promise<ActionResult<T>>, done: (data: T) => string) => {
    if (!valid()) return;
    setBusy(true);
    const result = await work();
    setBusy(false);
    if (!result.ok) setErrors(result.error.fieldErrors ?? {});
    setNotice(result.ok ? { text: done(result.data), error: false } : { text: result.error.message, error: true });
  };
  const onTest = () => void run(() => test(content), () => "Sent to your own email address. Check how it looks there.");
  const onSend = () => void run(() => send({ id, content }), (campaign) => {
    onSent(campaign);
    setContent(draft(content.kind));
    setId(crypto.randomUUID());
    setConfirming(false);
    return `On its way to ${campaign.recipients} ${campaign.recipients === 1 ? "person" : "people"}.`;
  });
  const days = Math.ceil(audience / dailyLimit);
  return (
    <section aria-labelledby="write-email" className="card p-5">
      <h2 id="write-email" className="text-lg font-semibold">Write an email</h2>
      <div className="mt-4 grid gap-8 lg:grid-cols-2">
        <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); setConfirming(valid()); }}>
          <fieldset>
            <legend className="text-sm font-medium">About</legend>
            <div className="mt-1 flex gap-5 text-sm">
              {CAMPAIGN_KINDS.map((kind) => (
                <label key={kind} className="flex items-center gap-2 py-1"><input type="radio" name="kind" checked={content.kind === kind} onChange={() => { const { subject, heading, buttonLabel } = draft(kind); change({ kind, subject, heading, buttonLabel }); }} /> {CAMPAIGN_INFO[kind].label}</label>
              ))}
            </div>
          </fieldset>
          <Text label="Subject" max={70} value={content.subject} error={errors["subject"]?.[0]} onChange={(subject) => change({ subject })} />
          <Text label="Heading" max={80} value={content.heading} error={errors["heading"]?.[0]} onChange={(heading) => change({ heading })} />
          <Text label="Message" max={2000} rows={7} hint="Leave an empty line between paragraphs. State only offers that are live in the shop." value={content.body} error={errors["body"]?.[0]} onChange={(body) => change({ body })} />
          <Text label="Button" max={30} hint={`Opens the ${CAMPAIGN_INFO[content.kind].label} page.`} value={content.buttonLabel} error={errors["buttonLabel"]?.[0]} onChange={(buttonLabel) => change({ buttonLabel })} />
          <label className="block text-sm font-medium">Picture
            <select className="input mt-1 font-normal" value={content.imageUploadId ?? ""} onChange={(e) => change({ imageUploadId: e.target.value || null })}>
              <option value="">None</option>
              {library.map((image) => <option key={image.uploadId} value={image.uploadId}>{image.name}</option>)}
            </select>
          </label>
          {imageUpload}
          <p role={notice?.error ? "alert" : "status"} className={`text-sm ${notice?.error ? "text-red-700" : "text-emerald-800"}`}>{notice?.text ?? null}</p>
          {confirming ? (
            <div role="group" aria-label="Confirm sending" className="space-y-3 rounded-lg border p-4 text-sm">
              <p>Send “{content.subject}” to <strong>{audience} {audience === 1 ? "person" : "people"}</strong>?{days > 1 && ` At ${dailyLimit} a day this takes about ${days} days.`} Emails already sent can&apos;t be taken back.</p>
              <div className="flex gap-2">
                <button type="button" className="abtn-dark" disabled={busy} onClick={onSend}>{busy ? "Sending…" : "Yes, send it"}</button>
                <button type="button" className="abtn-light" disabled={busy} onClick={() => setConfirming(false)}>Not yet</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="abtn-light" disabled={busy} onClick={onTest}>Send me a test</button>
              <button type="submit" className="abtn-dark" disabled={busy || audience === 0}>Send to subscribers</button>
            </div>
          )}
        </form>
        <Preview content={content} image={library.find((item) => item.uploadId === content.imageUploadId)} />
      </div>
    </section>
  );
}

function Text({ label, hint, error, value, max, rows, onChange }: { label: string; hint?: string; error: string | undefined; value: string; max: number; rows?: number; onChange: (value: string) => void }) {
  const id = useId();
  const shared = { id, value, maxLength: max, className: "input mt-1", "aria-invalid": error ? true : undefined, "aria-describedby": `${id}-hint ${id}-error`, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value) };
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {rows ? <textarea rows={rows} {...shared} /> : <input {...shared} />}
      <p id={`${id}-hint`} className="mt-1 text-xs text-neutral-600 empty:hidden">{hint}</p>
      <p id={`${id}-error`} className="mt-1 text-xs text-red-700 empty:hidden">{error}</p>
    </div>
  );
}

/** Roughly what arrives. The test email shows it exactly. */
function Preview({ content, image }: { content: CampaignContent; image: ImageLibraryItemDto | undefined }) {
  return (
    <div>
      <p className="text-sm font-medium">Preview</p>
      <div role="region" aria-label="Email preview" className="mt-1 rounded-lg bg-cream p-4">
        <div className="mx-auto max-w-[480px] space-y-4 bg-white p-6 text-sm">
          <p className="text-center text-base tracking-[0.3em]">SECRET LIFE <span className="text-blush">♥</span></p>
          {image && <Image src={image.url} alt="" width={480} height={320} sizes="480px" className="h-auto w-full" />}
          <p className="break-words text-xl">{content.heading}</p>
          <p className="whitespace-pre-line break-words leading-relaxed">{content.body || "Your message"}</p>
          <p><span className="inline-block bg-ink px-6 py-3 text-xs uppercase tracking-[0.15em] text-white">{content.buttonLabel}</span></p>
          <p className="border-t pt-3 text-xs text-neutral-600">You get this email because you asked for our offers and news. <span className="underline">Unsubscribe</span></p>
        </div>
      </div>
    </div>
  );
}
