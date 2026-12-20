"use client";
import Image from "next/image";
import { Download, X } from "lucide-react";
import { useDismiss } from "@/components/ui/useDismiss";

export interface LightboxPhoto {
  /** A 10-minute signed link to the original. */
  readonly src: string;
  readonly name: string;
  /** What the picture is. Default: "Customer photo". */
  readonly label?: string;
}

/** Full-screen view of one customer photo or bank slip, with a download of the original. */
export function Lightbox({ photo, onClose }: { photo: LightboxPhoto | null; onClose: () => void }) {
  const dialog = useDismiss<HTMLDivElement>(!!photo, onClose);
  if (!photo) return null;
  const label = `${photo.label ?? "Customer photo"} ${photo.name}`;
  return (
    <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4 outline-none sm:p-6" onClick={onClose}>
      <div className="flex flex-wrap items-center justify-between gap-3 text-white" onClick={(e) => e.stopPropagation()}>
        <p className="break-all font-mono text-sm">{photo.name}</p>
        <div className="flex gap-2">
          <a href={photo.src} download={photo.name} className="abtn bg-white text-ink"><Download size={15} /> Download original</a>
          <button type="button" onClick={onClose} className="abtn text-white hover:bg-white/10" aria-label="Close photo"><X size={20} /></button>
        </div>
      </div>
      <div className="relative mt-4 flex-1"><Image src={photo.src} alt={label} fill sizes="100vw" unoptimized className="object-contain" /></div>
      <p className="mt-3 text-center text-xs text-white/70">Press Esc or click outside the photo to close</p>
    </div>
  );
}
