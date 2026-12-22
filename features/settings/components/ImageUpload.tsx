"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Upload } from "lucide-react";
import { createHttpUploader, STAFF_UPLOADS, UploadFailed, type Uploader } from "@/features/uploads";
import type { ImageLibraryItemDto } from "@/shared/catalog";

export const staffUploader = createHttpUploader(STAFF_UPLOADS);

export function Preview({ library, uploadId, className }: { library: readonly ImageLibraryItemDto[]; uploadId: string | null; className: string }) {
  const image = library.find((item) => item.uploadId === uploadId);
  return <div className={`relative shrink-0 overflow-hidden rounded bg-cream ${className}`}>{image && <Image src={image.url} alt="" fill sizes="122px" className="object-cover" />}</div>;
}

/** Uploads the chosen files one after another, so they are added in the order they were picked. */
export function UploadButton({ label, multiple = false, disabled = false, room, uploader, onUploaded }: { label: string; multiple?: boolean; disabled?: boolean; room: number; uploader: Uploader; onUploaded: (uploadId: string) => void }) {
  const router = useRouter();
  const id = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const send = async (files: readonly File[]) => {
    setProblem(files.length > room ? `Only ${room} more ${room === 1 ? "fits" : "fit"}, so the rest were left out.` : null);
    const chosen = files.slice(0, room);
    for (const [i, file] of chosen.entries()) {
      setBusy(`Uploading ${i + 1} of ${chosen.length}`);
      try {
        const { uploadId } = await uploader.upload(file, { purpose: "category_image", owner: { type: "catalog" } }, () => undefined);
        if (uploadId) onUploaded(uploadId);
      } catch (error) {
        setProblem(`${file.name}: ${error instanceof UploadFailed ? error.message : "The upload didn't work. Please try again."}`);
      }
    }
    setBusy(null);
    if (chosen.length > 0) router.refresh(); // Brings the new pictures into the library, for the previews.
  };
  const off = disabled || busy !== null;
  return (
    <div className="text-xs">
      <label htmlFor={id} className={`btn-ghost inline-flex cursor-pointer items-center gap-1.5 focus-within:ring-2 ${off ? "pointer-events-none opacity-50" : ""}`}><Upload size={13} /> {label}
        <input id={id} type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} className="sr-only" disabled={off}
          onChange={(e) => { void send([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </label>
      <p role="status" className="mt-1 text-neutral-600">{busy}</p>
      <p role="alert" className="text-red-700">{problem}</p>
    </div>
  );
}
