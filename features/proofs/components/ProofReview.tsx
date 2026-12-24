"use client";
import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";
import { CheckCircle2, PenLine, ZoomIn, ZoomOut } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { ActionResult } from "@/shared/action-result";
import type { CustomerProofDto, ProofDecisionChoice, ProofDecisionResultDto } from "@/shared/schemas/proofs";
import { ApproveDialog } from "./ApproveDialog";

export type DecideProof = (input: { readonly decision: ProofDecisionChoice; readonly note?: string }) => Promise<ActionResult<ProofDecisionResultDto>>;

export interface ProofReviewProps {
  readonly proof: CustomerProofDto;
  readonly decide: DecideProof;
  /** The order page, for links back. */
  readonly orderHref: string;
}

/** Why the buttons are off, in the customer's words (null when they may decide). */
function lockedReason(proof: CustomerProofDto): string | null {
  if (!proof.isLatest) return "This proof has been replaced by a newer version.";
  if (proof.decision === "approved") return `You approved this proof${proof.decidedAt ? ` on ${formatDateTime(proof.decidedAt)}` : ""}.`;
  if (proof.decision === "changes_requested") return `You asked for changes${proof.decidedAt ? ` on ${formatDateTime(proof.decidedAt)}` : ""}. We'll send a new version.`;
  return proof.canDecide ? null : "This order isn't waiting for your answer any more.";
}

const DONE_TEXT: Record<ProofDecisionChoice, string> = {
  approved: "Thank you! We're printing your order now.",
  changes_requested: "Thanks, we've got your changes. We'll send a new proof soon.",
};

/** The customer's proof page: preview, the designer's message, approve or ask for changes. Mobile first. */
export function ProofReview({ proof, decide, orderHref }: ProofReviewProps) {
  const id = useId();
  const [mode, setMode] = useState<"idle" | "confirm" | "changes">("idle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field: boolean } | null>(null);
  const [done, setDone] = useState<ProofDecisionResultDto | null>(null);
  const locked = done ? null : lockedReason(proof);
  const canAct = !done && !locked && !busy;
  const extra = proof.revisionsUsed >= proof.freeRevisions;

  const submit = async (decision: ProofDecisionChoice) => {
    setBusy(true);
    setError(null);
    const result = await decide(decision === "approved" ? { decision } : { decision, note: note.trim() });
    setBusy(false);
    setMode("idle");
    if (result.ok) return setDone(result.data);
    setError({ text: result.error.fieldErrors?.["note"]?.[0] ?? result.error.message, field: Boolean(result.error.fieldErrors?.["note"]) });
    if (result.error.fieldErrors?.["note"]) setMode("changes");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <p className="eyebrow">Order #{proof.orderNumber} · Proof version {proof.version}</p>
        <h1 className="h-display mt-1 text-4xl">Your design proof</h1>
        <p className="mt-1 text-sm text-stone">Sent {formatDateTime(proof.sentAt)}</p>
      </header>
      <ProofPreview url={proof.previewUrl} version={proof.version} />
      {proof.message && <blockquote className="whitespace-pre-line border-l-2 border-burgundy pl-4 text-sm">{proof.message}</blockquote>}
      <ul className="text-sm text-stone">
        {proof.items.map((item, i) => <li key={`${item.productName}-${i}`}>{item.qty} × {item.productName} ({item.sizeLabel}{item.colourName ? `, ${item.colourName}` : ""}{item.frameTypeName ? `, ${item.frameTypeName}` : ""})</li>)}
      </ul>
      <p className="text-sm text-stone">Revisions used: {proof.revisionsUsed} of {proof.freeRevisions} free.{extra && " Additional revisions may incur a fee."}</p>

      {done && <p role="status" className="flex items-center gap-2 border border-sage p-4 text-sm"><CheckCircle2 size={18} aria-hidden /> {DONE_TEXT[done.decision]}</p>}
      {locked && <p role="status" className="border border-stone/40 p-4 text-sm">{locked}</p>}
      {error && !error.field && <p role="alert" className="text-sm text-burgundy">{error.text}</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" className="btn-primary min-h-14 justify-center text-base" disabled={!canAct} onClick={() => setMode("confirm")}><CheckCircle2 size={18} aria-hidden /> Approve</button>
        <button type="button" className="btn-outline min-h-14 justify-center text-base" disabled={!canAct} aria-expanded={mode === "changes"} aria-controls={`${id}-changes`} onClick={() => setMode("changes")}><PenLine size={18} aria-hidden /> Request changes</button>
      </div>

      {mode === "changes" && canAct && (
        <form id={`${id}-changes`} className="space-y-2" onSubmit={(e) => { e.preventDefault(); void submit("changes_requested"); }}>
          <label htmlFor={`${id}-note`} className="block text-sm font-medium">What would you like us to change?</label>
          <textarea id={`${id}-note`} rows={4} className="input w-full" maxLength={1000} value={note} required minLength={10} aria-describedby={`${id}-hint ${id}-error`} aria-invalid={error?.field ?? false} onChange={(e) => setNote(e.target.value)} />
          <p id={`${id}-hint`} className="text-xs text-stone">At least 10 characters. {extra && "Additional revisions may incur a fee."}</p>
          <p id={`${id}-error`} role="alert" className="text-sm text-burgundy">{error?.field ? error.text : null}</p>
          <button type="submit" className="btn-primary" disabled={busy || note.trim().length < 10}>Send my changes</button>
        </form>
      )}
      <ApproveDialog open={mode === "confirm"} busy={busy} onCancel={() => setMode("idle")} onConfirm={() => void submit("approved")} />
      <Link href={orderHref} className="link-underline inline-block text-sm">Back to your order</Link>
    </div>
  );
}

function ProofPreview({ url, version }: { url: string | null; version: number }) {
  const [zoomed, setZoomed] = useState(false);
  if (!url) return <p className="border border-stone/40 p-6 text-sm">This proof is a PDF. Open it from the email or WhatsApp message we sent you.</p>;
  return (
    <figure>
      <div className={`border border-line bg-paper ${zoomed ? "max-h-[80vh] overflow-auto" : ""}`}>
        <div className={`relative ${zoomed ? "aspect-[4/5] w-[220%]" : "aspect-[4/5] w-full"}`}>
          <Image src={url} alt={`Design proof, version ${version}`} fill sizes={zoomed ? "220vw" : "(min-width: 672px) 672px, 100vw"} unoptimized className="object-contain" />
        </div>
      </div>
      <figcaption className="mt-2 flex items-center justify-between text-xs text-stone">
        <span>Preview with a watermark. The printed frame has no watermark.</span>
        <button type="button" className="inline-flex min-h-10 items-center gap-1 underline" aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)}>
          {zoomed ? <ZoomOut size={14} aria-hidden /> : <ZoomIn size={14} aria-hidden />} {zoomed ? "Zoom out" : "Zoom in"}
        </button>
      </figcaption>
    </figure>
  );
}
