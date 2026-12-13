"use client";
import { useId, useState } from "react";
import { ExternalLink, ImagePlus, Send } from "lucide-react";
import { Modal } from "@/components/ui/admin";
import { createHttpUploader, STAFF_UPLOADS, UploadFailed, type Uploader } from "@/features/uploads";
import type { ActionResult } from "@/shared/action-result";
import type { ProofChannel, ProofListInput, ProofSentDto, SendProofInput, StaffProofDto } from "@/shared/schemas/proofs";

/** The proof server actions (app/admin/(panel)/orders/actions.ts). The server authorizes each one. */
export interface StaffProofActions {
  send(input: SendProofInput): Promise<ActionResult<ProofSentDto>>;
  list(input: ProofListInput): Promise<ActionResult<StaffProofDto[]>>;
}

export interface SendProofProps {
  readonly order: { readonly id: string; readonly number: string; readonly customerName: string; readonly proofChannel: ProofChannel };
  readonly actions: StaffProofActions;
  /** Called after "Done": the order is in proof_sent now. */
  readonly onSent: (sent: ProofSentDto) => void;
  readonly uploader?: Uploader;
}

const staffUploader = createHttpUploader(STAFF_UPLOADS);
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

/** "Upload & send proof": uploads the file, sends it, then offers the WhatsApp link to send. */
export function SendProof({ order, actions, onSent, uploader = staffUploader }: SendProofProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="abtn-dark justify-center" onClick={() => setOpen(true)}><Send size={16} /> Upload &amp; send proof</button>
      {open && <SendProofModal order={order} actions={actions} uploader={uploader} onClose={() => setOpen(false)} onSent={(sent) => { setOpen(false); onSent(sent); }} />}
    </>
  );
}

function SendProofModal({ order, actions, uploader, onClose, onSent }: Required<Omit<SendProofProps, "onSent">> & { onClose: () => void; onSent: (sent: ProofSentDto) => void }) {
  const id = useId();
  const [file, setFile] = useState<{ name: string; uploadId: string | null; progress: number } | null>(null);
  const [channel, setChannel] = useState<ProofChannel>(order.proofChannel);
  const [message, setMessage] = useState(`Hi ${order.customerName.split(" ")[0] ?? ""}! Here's the design proof for your order #${order.number}. Please approve it, or tell us what to change.`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<ProofSentDto | null>(null);

  const upload = async (picked: File) => {
    setError(null);
    setFile({ name: picked.name, uploadId: null, progress: 0 });
    try {
      const outcome = await uploader.upload(picked, { purpose: "proof", owner: { type: "order", orderId: order.id } }, (progress) => setFile({ name: picked.name, uploadId: null, progress }));
      setFile({ name: picked.name, uploadId: outcome.uploadId, progress: 1 });
    } catch (e) {
      setFile(null);
      setError(e instanceof UploadFailed ? e.message : "The upload didn't work. Please try again.");
    }
  };
  const send = async () => {
    if (!file?.uploadId) return;
    setBusy(true);
    setError(null);
    const result = await actions.send({ orderId: order.id, uploadId: file.uploadId, channel, message });
    setBusy(false);
    if (result.ok) setSent(result.data);
    else setError(result.error.fieldErrors ? Object.values(result.error.fieldErrors).flat()[0] ?? result.error.message : result.error.message);
  };

  if (sent) {
    return (
      <Modal open onClose={() => onSent(sent)} title={`Proof v${sent.version} sent · #${order.number}`} footer={<button type="button" className="abtn-dark" onClick={() => onSent(sent)}>Done</button>}>
        <p className="text-sm">The order is now awaiting the customer&apos;s approval.{sent.whatsappUrl ? " Open WhatsApp to send the message and link from the business phone." : " The customer will get the link by email."}</p>
        {sent.whatsappUrl && <a href={sent.whatsappUrl} target="_blank" rel="noopener noreferrer" className="abtn-light mt-4"><ExternalLink size={15} /> Open WhatsApp</a>}
      </Modal>
    );
  }
  return (
    <Modal open onClose={onClose} title={`Send proof · #${order.number}`}
      footer={<><button type="button" className="abtn-light" onClick={onClose}>Cancel</button><button type="button" className="abtn-dark" disabled={busy || !file?.uploadId || message.trim().length < 10} onClick={() => void send()}><Send size={15} /> Send to customer</button></>}>
      <div className="space-y-5">
        <div>
          <label htmlFor={`${id}-file`} className="label">Design proof (JPG, PNG, WebP or PDF)</label>
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-neutral-300 bg-cream p-4 text-sm">
            <ImagePlus size={18} aria-hidden />
            {file ? `${file.name} · ${file.uploadId ? "uploaded" : `${Math.round(file.progress * 100)}%`}` : "Choose the proof file"}
            <input id={`${id}-file`} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => { const picked = e.target.files?.[0]; if (picked) void upload(picked); }} />
          </label>
          <p className="mt-1 text-xs text-neutral-600">Customers see a watermarked preview, never this file. PDFs have no preview: the customer opens the link from the message.</p>
        </div>
        <fieldset><legend className="label">Send via</legend>
          <div className="flex gap-2">{(["whatsapp", "email"] as const).map((v) => <button key={v} type="button" onClick={() => setChannel(v)} aria-pressed={channel === v} className={`rounded-lg border px-3 py-2 text-sm ${channel === v ? "border-ink bg-ink text-white" : ""}`}>{v === "whatsapp" ? "WhatsApp" : "Email"}</button>)}</div>
        </fieldset>
        <div>
          <label htmlFor={`${id}-message`} className="label">Message</label>
          <textarea id={`${id}-message`} rows={4} className="input" maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </div>
        <p role="alert" aria-live="assertive" className="text-sm text-blush-deep">{error}</p>
      </div>
    </Modal>
  );
}
