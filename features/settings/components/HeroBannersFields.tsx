"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { ArrowDown, ArrowUp, Trash2, Upload } from "lucide-react";
import { createHttpUploader, STAFF_UPLOADS, UploadFailed, type Uploader } from "@/features/uploads";
import type { ImageLibraryItemDto } from "@/shared/catalog";
import { MAX_HERO_BANNERS, type HeroBannerSetting } from "@/shared/schemas/settings";

export type HeroBannerRow = HeroBannerSetting & { readonly key: number };
type Props = {
  readonly banners: readonly HeroBannerRow[];
  readonly onChange: (update: (banners: readonly HeroBannerRow[]) => readonly HeroBannerRow[]) => void;
  readonly library: readonly ImageLibraryItemDto[];
  readonly error: string | undefined;
  /** Swappable for tests. */
  readonly uploader?: Uploader;
};

const staffUploader = createHttpUploader(STAFF_UPLOADS);
const iconButton = "grid h-10 w-10 place-items-center rounded hover:bg-neutral-100 disabled:opacity-30";

/** The big pictures at the top of the home page: upload one or many, then describe and order them. */
export function HeroBannersFields({ banners, onChange, library, error, uploader = staffUploader }: Props) {
  const edit = (key: number, change: Partial<HeroBannerSetting>) => onChange((rows) => rows.map((b) => (b.key === key ? { ...b, ...change } : b)));
  const move = (i: number, by: 1 | -1) => onChange((rows) => {
    const row = rows[i];
    const rest = rows.filter((_, at) => at !== i);
    return row ? [...rest.slice(0, i + by), row, ...rest.slice(i + by)] : rows;
  });
  const add = (imageUploadId: string) => onChange((rows) => [...rows, { key: Math.max(-1, ...rows.map((b) => b.key)) + 1, imageUploadId, phoneImageUploadId: null, alt: "" }]);
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-medium">Top banners</legend>
      <p className="text-xs text-neutral-600">The big pictures at the top of the home page. With more than one, they change by themselves in this order. Best size: 2000 × 1047 px for computers, 1080 × 1350 px for phones. Other shapes are cropped at the edges. With none, the built-in calendar banner shows.</p>
      {banners.map((banner, i) => (
        <div key={banner.key} role="group" aria-label={`Banner ${i + 1}`} className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center gap-3">
            <Preview library={library} uploadId={banner.imageUploadId} className="h-16 w-[122px]" />
            <span className="text-sm font-medium">Banner {i + 1}</span>
            <span className="ml-auto flex">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move banner ${i + 1} up`} className={iconButton}><ArrowUp size={16} /></button>
              <button type="button" disabled={i === banners.length - 1} onClick={() => move(i, 1)} aria-label={`Move banner ${i + 1} down`} className={iconButton}><ArrowDown size={16} /></button>
              <button type="button" onClick={() => onChange((rows) => rows.filter((b) => b.key !== banner.key))} aria-label={`Remove banner ${i + 1}`} className={`${iconButton} text-red-700`}><Trash2 size={16} /></button>
            </span>
          </div>
          <label className="block text-sm">What it says or shows
            <input maxLength={200} className="input mt-1" placeholder="e.g. 10% off 2027 desk calendars" value={banner.alt} onChange={(e) => edit(banner.key, { alt: e.target.value })} />
          </label>
          <PhonePicture banner={banner} library={library} uploader={uploader} onChange={(phoneImageUploadId) => edit(banner.key, { phoneImageUploadId })} />
        </div>
      ))}
      <UploadButton label="Upload banners" multiple disabled={banners.length >= MAX_HERO_BANNERS} room={MAX_HERO_BANNERS - banners.length} uploader={uploader} onUploaded={add} />
      <p className="text-xs text-red-700">{error ?? null}</p>
    </fieldset>
  );
}

function Preview({ library, uploadId, className }: { library: readonly ImageLibraryItemDto[]; uploadId: string | null; className: string }) {
  const image = library.find((item) => item.uploadId === uploadId);
  return <div className={`relative shrink-0 overflow-hidden rounded bg-cream ${className}`}>{image && <Image src={image.url} alt="" fill sizes="122px" className="object-cover" />}</div>;
}

function PhonePicture({ banner, library, uploader, onChange }: { banner: HeroBannerRow; library: readonly ImageLibraryItemDto[]; uploader: Uploader; onChange: (uploadId: string | null) => void }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      {banner.phoneImageUploadId && <Preview library={library} uploadId={banner.phoneImageUploadId} className="h-[60px] w-12" />}
      <span className="text-xs text-neutral-600">{banner.phoneImageUploadId ? "Phone picture" : "Phones show the middle of this picture."}</span>
      {banner.phoneImageUploadId
        ? <button type="button" className="text-xs underline" onClick={() => onChange(null)}>Remove phone picture</button>
        : <UploadButton label="Add a phone picture" room={1} uploader={uploader} onUploaded={onChange} />}
    </div>
  );
}

/** Uploads the chosen files one after another, so they are added in the order they were picked. */
function UploadButton({ label, multiple = false, disabled = false, room, uploader, onUploaded }: { label: string; multiple?: boolean; disabled?: boolean; room: number; uploader: Uploader; onUploaded: (uploadId: string) => void }) {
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
