"use client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Upload } from "lucide-react";
import { createHttpUploader, STAFF_UPLOADS, UploadFailed, type UploadPurpose } from "@/features/uploads";

const staffUploader = createHttpUploader(STAFF_UPLOADS);

/**
 * Uploads a catalogue image through the staff routes. The server checks and re-encodes it to
 * WebP in the public bucket; the page then refreshes so the image appears in the library.
 */
export function CatalogImageUpload({ purpose, disabled = false }: { purpose: Extract<UploadPurpose, "product_image" | "category_image">; disabled?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [state, setState] = useState<{ busy: boolean; progress: number; message: string | null; error: boolean }>({ busy: false, progress: 0, message: null, error: false });

  const send = async (file: File | undefined) => {
    if (!file) return;
    setState({ busy: true, progress: 0, message: null, error: false });
    try {
      await staffUploader.upload(file, { purpose, owner: { type: "catalog" } }, (progress) => setState((s) => ({ ...s, progress })));
      setState({ busy: false, progress: 1, message: `${file.name} uploaded. Choose it from the library.`, error: false });
      router.refresh();
    } catch (error) {
      setState({ busy: false, progress: 0, message: error instanceof UploadFailed ? error.message : "The upload didn't work. Please try again.", error: true });
    }
  };

  return (
    <div className="text-xs">
      <label htmlFor={id} className={`btn-ghost inline-flex cursor-pointer items-center gap-1.5 ${disabled || state.busy ? "pointer-events-none opacity-50" : ""}`}>
        <Upload size={13} /> {state.busy ? `Uploading ${Math.round(state.progress * 100)}%` : "Upload new image"}
      </label>
      <input id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={disabled || state.busy}
        onChange={(e) => { void send(e.target.files?.[0]); e.target.value = ""; }} />
      <p aria-live="polite" role={state.error ? "alert" : undefined} className={`mt-1 ${state.error ? "text-blush-deep" : "text-neutral-600"}`}>{state.message}</p>
    </div>
  );
}
