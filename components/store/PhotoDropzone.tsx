"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { ImagePlus, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import type { UploadedPhoto } from "./CartProvider";

/** Files under this size are usually WhatsApp-compressed or screenshots, which print blurry. */
const LOW_RES_BYTES = 300_000;

/**
 * One upload slot: drag-and-drop or click/keyboard to pick a file, with preview, replace and remove.
 * UI-only: it creates a local preview URL. Wire `onChange` to real storage (S3 / Cloudinary / Supabase) later.
 */
export function PhotoDropzone({ index, photo, onChange, compact = false, label }: {
  index: number; photo: UploadedPhoto | null; onChange: (p: UploadedPhoto | null) => void; compact?: boolean; label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const name = label ?? `Photo ${index + 1}`;

  const set = (next: UploadedPhoto | null) => {
    if (photo?.url.startsWith("blob:")) URL.revokeObjectURL(photo.url);
    onChange(next);
  };
  const pick = (f?: File) => {
    if (f && f.type.startsWith("image/")) set({ name: f.name, url: URL.createObjectURL(f), size: f.size });
  };
  const lowRes = photo?.size !== undefined && photo.size < LOW_RES_BYTES;

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        onClick={() => !photo && input.current?.click()}
        className={`group relative aspect-[4/5] overflow-hidden border transition focus-within:ring-2 focus-within:ring-ink focus-within:ring-offset-2 ${photo ? "border-neutral-200" : `cursor-pointer border-dashed ${drag ? "border-ink bg-cream" : "border-neutral-400 bg-white hover:border-ink"}`}`}
      >
        {photo ? (
          <>
            <Image src={photo.url} alt={`${name}: ${photo.name}`} fill sizes="200px" className="object-cover" unoptimized />
            {/* Always visible on touch screens; on desktop it appears on hover or keyboard focus. */}
            <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-gradient-to-t from-black/60 to-transparent p-2 md:opacity-0 md:transition md:group-focus-within:opacity-100 md:group-hover:opacity-100">
              <button type="button" onClick={() => input.current?.click()} className="grid h-9 w-9 place-items-center rounded-full bg-white" aria-label={`Replace ${name.toLowerCase()}`}><RefreshCw size={15} /></button>
              <button type="button" onClick={() => set(null)} className="grid h-9 w-9 place-items-center rounded-full bg-white" aria-label={`Remove ${name.toLowerCase()}`}><Trash2 size={15} /></button>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-2 text-center text-neutral-600" aria-hidden>
            <ImagePlus size={compact ? 18 : 24} strokeWidth={1.5} />
            <span className="text-[11px] uppercase tracking-[0.15em]">{name}</span>
            {!compact && <span className="text-[11px] normal-case">Drop or click to upload</span>}
          </div>
        )}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/heic,image/webp" className="sr-only" aria-label={photo ? `Replace ${name.toLowerCase()}` : `Upload ${name.toLowerCase()}`}
          onClick={(e) => e.stopPropagation()} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {photo && <p className="mt-1 truncate text-[11px] text-neutral-600" title={photo.name}>{photo.name}</p>}
      {lowRes && <p className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-800"><TriangleAlert size={11} className="shrink-0" /> Low resolution, may print blurry</p>}
    </div>
  );
}
