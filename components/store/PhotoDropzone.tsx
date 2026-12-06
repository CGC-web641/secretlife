"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { ImagePlus, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import type { UploadedPhoto } from "./CartProvider";

/** One upload slot. UI-only: creates a local preview URL. Wire to real storage later. */
export function PhotoDropzone({ index, photo, onChange, compact = false, label }: {
  index: number; photo: UploadedPhoto | null; onChange: (p: UploadedPhoto | null) => void; compact?: boolean; label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const pick = (f?: File) => f && f.type.startsWith("image/") && onChange({ name: f.name, url: URL.createObjectURL(f), size: f.size });
  const lowRes = photo?.size !== undefined && photo.size < 300_000;

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        onClick={() => !photo && input.current?.click()}
        className={`group relative aspect-[4/5] overflow-hidden border transition ${photo ? "border-neutral-200" : `cursor-pointer border-dashed ${drag ? "border-ink bg-cream" : "border-neutral-300 hover:border-ink"}`}`}
      >
        {photo ? (
          <>
            <Image src={photo.url} alt={`Photo ${index + 1}`} fill sizes="200px" className="object-cover" unoptimized />
            <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-gradient-to-t from-black/60 to-transparent p-2 opacity-0 transition group-hover:opacity-100">
              <button type="button" onClick={() => input.current?.click()} className="rounded-full bg-white p-1.5" aria-label="Replace photo"><RefreshCw size={14} /></button>
              <button type="button" onClick={() => onChange(null)} className="rounded-full bg-white p-1.5" aria-label="Remove photo"><Trash2 size={14} /></button>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-neutral-500">
            <ImagePlus size={compact ? 18 : 24} strokeWidth={1.5} />
            <span className="text-[11px] uppercase tracking-[0.15em]">{label ?? `Photo ${index + 1}`}</span>
            {!compact && <span className="text-[11px] normal-case text-neutral-400">Drop or click to upload</span>}
          </div>
        )}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/heic,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      {photo && <p className="mt-1 truncate text-[11px] text-neutral-500" title={photo.name}>{photo.name}</p>}
      {lowRes && <p className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-700"><TriangleAlert size={11} /> Low resolution — may print blurry</p>}
    </div>
  );
}
