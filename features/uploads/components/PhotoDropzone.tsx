"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { FileText, ImagePlus, RefreshCw, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
import { UploadFailed, type UploadedPhoto, type UploadTarget } from "../types";
import { makeThumbnail } from "../thumbnail";
import { useUploader } from "./UploaderProvider";

type SlotState =
  | { readonly step: "idle" }
  | { readonly step: "uploading"; readonly progress: number; readonly preview: string; readonly name: string }
  | { readonly step: "failed"; readonly message: string; readonly file: File };

const PHOTO_TYPES = "image/jpeg,image/png,image/heic,image/heif,image/webp";
const CART_PHOTO: UploadTarget = { purpose: "photo", owner: { type: "cart" } };

const acceptable = (file: File, pdf: boolean): boolean => file.type.startsWith("image/") || /\.hei[cf]$/i.test(file.name) || (pdf && file.type === "application/pdf");
const isPdf = (photo: UploadedPhoto): boolean => /\.pdf$/i.test(photo.name);

/**
 * One upload slot: drag and drop, or click / keyboard to pick a file. The file goes to storage
 * through the injected uploader (signed URL, progress, server check), then shows a local
 * preview. Rejected files explain why and offer Retry; low-resolution photos get a warning.
 */
export function PhotoDropzone({ index, photo, onChange, compact = false, label, target = CART_PHOTO }: {
  index: number; photo: UploadedPhoto | null; onChange: (p: UploadedPhoto | null) => void; compact?: boolean; label?: string; target?: UploadTarget;
}) {
  const uploader = useUploader();
  const input = useRef<HTMLInputElement>(null);
  const attempt = useRef(0);
  const [drag, setDrag] = useState(false);
  const [state, setState] = useState<SlotState>({ step: "idle" });
  const name = label ?? `Photo ${index + 1}`;
  const lower = name.toLowerCase();
  const pdfAllowed = target.purpose === "slip";

  // A slot that goes away mid-upload ignores the late result.
  useEffect(() => () => { attempt.current++; }, []);

  const replace = (next: UploadedPhoto | null) => {
    if (photo?.url.startsWith("blob:")) URL.revokeObjectURL(photo.url);
    onChange(next);
  };

  const send = async (file: File) => {
    const mine = ++attempt.current;
    const preview = URL.createObjectURL(file);
    setState({ step: "uploading", progress: 0, preview, name: file.name });
    try {
      const outcome = await uploader.upload(file, target, (progress) => {
        if (attempt.current === mine) setState({ step: "uploading", progress, preview, name: file.name });
      });
      const thumb = target.owner.type === "cart" ? await makeThumbnail(file) : null;
      if (attempt.current !== mine) return URL.revokeObjectURL(preview);
      setState({ step: "idle" });
      replace({ name: file.name, url: preview, uploadId: outcome.uploadId, lowResolution: outcome.lowResolution, ...(thumb ? { thumb } : {}) });
    } catch (error) {
      URL.revokeObjectURL(preview);
      if (attempt.current !== mine) return;
      setState({ step: "failed", message: error instanceof UploadFailed ? error.message : "The upload didn't work. Please try again.", file });
    }
  };

  const pick = (file?: File) => {
    if (file && acceptable(file, pdfAllowed)) void send(file);
  };

  const busy = state.step === "uploading";
  const empty = !photo && !busy;

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        onClick={() => empty && input.current?.click()}
        className={`group relative aspect-[4/5] overflow-hidden border transition focus-within:ring-2 focus-within:ring-ink focus-within:ring-offset-2 ${!empty ? "border-neutral-200" : `cursor-pointer border-dashed ${drag ? "border-ink bg-cream" : "border-neutral-400 bg-white hover:border-ink"}`}`}
      >
        {busy ? <Uploading name={name} preview={state.preview} progress={state.progress} /> : photo ? (
          <>
            {isPdf(photo)
              ? <div className="absolute inset-0 grid place-items-center bg-cream text-neutral-600"><FileText size={28} strokeWidth={1.5} aria-label={`${name}: ${photo.name}`} /></div>
              : <Image src={photo.url} alt={`${name}: ${photo.name}`} fill sizes="200px" className="object-cover" unoptimized />}
            {/* Always visible on touch screens; on desktop it appears on hover or keyboard focus. */}
            <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-gradient-to-t from-black/60 to-transparent p-2 md:opacity-0 md:transition md:group-focus-within:opacity-100 md:group-hover:opacity-100">
              <button type="button" onClick={() => input.current?.click()} className="grid h-9 w-9 place-items-center rounded-full bg-white" aria-label={`Replace ${lower}`}><RefreshCw size={15} /></button>
              <button type="button" onClick={() => replace(null)} className="grid h-9 w-9 place-items-center rounded-full bg-white" aria-label={`Remove ${lower}`}><Trash2 size={15} /></button>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-2 text-center text-neutral-600" aria-hidden>
            <ImagePlus size={compact ? 18 : 24} strokeWidth={1.5} />
            <span className="text-[11px] uppercase tracking-[0.15em]">{name}</span>
            {!compact && <span className="text-[11px] normal-case">Drop or click to upload</span>}
          </div>
        )}
        <input ref={input} type="file" accept={pdfAllowed ? `${PHOTO_TYPES},application/pdf` : PHOTO_TYPES} className="sr-only" disabled={busy}
          aria-label={photo ? `Replace ${lower}` : `Upload ${lower}`}
          onClick={(e) => e.stopPropagation()} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <SlotStatus name={name} photo={photo} state={state} onRetry={(file) => void send(file)} />
    </div>
  );
}

function Uploading({ name, preview, progress }: { name: string; preview: string; progress: number }) {
  const percent = Math.round(progress * 100);
  return (
    <>
      <Image src={preview} alt="" fill sizes="200px" className="object-cover opacity-40" unoptimized />
      <div className="absolute inset-x-2 bottom-2">
        <div role="progressbar" aria-label={`Uploading ${name.toLowerCase()}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1.5 bg-white/80">
          <div className="h-full bg-ink transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      </div>
    </>
  );
}

function SlotStatus({ name, photo, state, onRetry }: { name: string; photo: UploadedPhoto | null; state: SlotState; onRetry: (file: File) => void }) {
  const announce = state.step === "uploading" ? `${name} uploading` : photo ? `${name} uploaded` : "";
  return (
    <>
      <p className="sr-only" aria-live="polite">{announce}</p>
      {state.step === "failed" && (
        <div role="alert" className="mt-1 text-[11px] text-blush-deep">
          <p>{state.message}</p>
          <button type="button" onClick={() => onRetry(state.file)} className="mt-1 inline-flex min-h-6 items-center gap-1 underline underline-offset-2"><RotateCcw size={11} /> Retry {name.toLowerCase()}</button>
        </div>
      )}
      {photo && state.step !== "uploading" && <p className="mt-1 truncate text-[11px] text-neutral-600" title={photo.name}>{photo.name}</p>}
      {photo?.lowResolution && state.step !== "uploading" && (
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-800"><TriangleAlert size={11} className="shrink-0" /> Low resolution for this size, may print blurry</p>
      )}
    </>
  );
}
