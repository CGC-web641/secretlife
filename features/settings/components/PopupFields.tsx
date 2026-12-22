"use client";
import type { Uploader } from "@/features/uploads";
import type { ImageLibraryItemDto } from "@/shared/catalog";
import { CAMPAIGN_INFO, CAMPAIGN_KINDS, type CampaignKind } from "@/shared/schemas/marketing";
import type { PromoPopupSetting } from "@/shared/schemas/settings";
import { Preview, staffUploader, UploadButton } from "./ImageUpload";
import { CheckField, TextField } from "./parts";

type Props = {
  readonly popup: PromoPopupSetting;
  readonly onChange: (update: (popup: PromoPopupSetting) => PromoPopupSetting) => void;
  readonly library: readonly ImageLibraryItemDto[];
  readonly error: string | undefined;
  /** Swappable for tests. */
  readonly uploader?: Uploader;
};

const EMPTY_NOW: Readonly<Record<CampaignKind, string>> = {
  new_arrivals: "It waits while the shop has no new products.",
  special_offers: "It waits while no product has a discount.",
};

const SHOWN: Readonly<Record<CampaignKind, string>> = { new_arrivals: "of the newest products", special_offers: "products on offer, the biggest discounts first," };

/** The pop-up over the home page: the products or the owner's picture, and one button. */
export function PopupFields({ popup, onChange, library, error, uploader = staffUploader }: Props) {
  const set = (change: Partial<PromoPopupSetting>) => onChange((p) => ({ ...p, ...change }));
  // The button follows the choice until the owner writes their own words.
  const choose = (kind: CampaignKind) => onChange((p) => ({ ...p, kind, buttonLabel: p.buttonLabel === CAMPAIGN_INFO[p.kind].label ? CAMPAIGN_INFO[kind].label : p.buttonLabel }));
  return (
    <fieldset className="space-y-4 border-t pt-4">
      <legend className="sr-only">Pop-up</legend>
      <p aria-hidden className="text-sm font-medium">Pop-up</p>
      <CheckField label="Show the pop-up on the home page" hint="Each visitor sees it once, and again when there is a new product, discount or picture." checked={popup.enabled} onChange={(enabled) => set({ enabled })} />
      <div role="radiogroup" aria-label="What it announces" className="flex flex-wrap gap-5 text-sm">
        {CAMPAIGN_KINDS.map((kind) => <label key={kind} className="flex items-center gap-2"><input type="radio" name="popup-kind" checked={popup.kind === kind} onChange={() => choose(kind)} /> {CAMPAIGN_INFO[kind].label}</label>)}
      </div>
      <p className="text-xs text-neutral-600">It shows up to 9 {SHOWN[popup.kind]} by itself. Each photo opens its product, and the button opens the {CAMPAIGN_INFO[popup.kind].label} page. {EMPTY_NOW[popup.kind]}</p>
      <div className="flex items-center gap-4">
        {popup.imageUploadId && <Preview library={library} uploadId={popup.imageUploadId} className="h-[100px] w-20" />}
        <div className="space-y-1 text-xs">
          <UploadButton label={popup.imageUploadId ? "Change the picture" : "Use my own picture instead"} room={1} uploader={uploader} onUploaded={(imageUploadId) => set({ imageUploadId })} />
          {popup.imageUploadId && <button type="button" className="underline" onClick={() => set({ imageUploadId: null, alt: "" })}>Remove it and show the products</button>}
          <p className="text-neutral-600">Best size: 1080 × 1350 px. Other shapes are cropped, and the bottom edge fades to white.</p>
        </div>
      </div>
      {popup.imageUploadId && <TextField label="What the picture says or shows" required maxLength={200} value={popup.alt} onChange={(e) => set({ alt: e.target.value })} />}
      <TextField label="Button words" required maxLength={30} value={popup.buttonLabel} onChange={(e) => set({ buttonLabel: e.target.value })} />
      <TextField label="Small line" maxLength={40} value={popup.note} onChange={(e) => set({ note: e.target.value })} hint="Under the button. Leave empty for none. Write “Limited time offer” only if the offer really ends." />
      <p className="text-xs text-red-700">{error ?? null}</p>
    </fieldset>
  );
}
