"use client";
import Image from "next/image";
import { useId, useState } from "react";
import { ArrowUp, Plus, Trash2 } from "lucide-react";
import type { ImageLibraryItemDto } from "@/shared/catalog";
import { MAX_CUSTOMER_REVIEWS, type CustomerReview, type SettingsValues } from "@/shared/schemas/settings";
import { HeroBannersFields, type HeroBannerRow } from "./HeroBannersFields";
import { PopupFields } from "./PopupFields";
import { SectionCard, TextField, useSectionSave, type SaveSettingsSection } from "./parts";

type Review = CustomerReview & { readonly key: number };
type HomeSectionProps = {
  readonly values: Pick<SettingsValues, "hero_banners" | "promo_popup" | "special_offer" | "customer_reviews">;
  readonly library: readonly ImageLibraryItemDto[];
  /** Adds a new image to the library. */
  readonly imageUpload: React.ReactNode;
  readonly save: SaveSettingsSection;
};

/** The home page's top banners, pop-up, offers panel and customer comments. */
export function HomeSection({ values, library, imageUpload, save }: HomeSectionProps) {
  const { busy, errors, notice, submit } = useSectionSave("home", save);
  const [banners, setBanners] = useState<readonly HeroBannerRow[]>(values.hero_banners.map((banner, key) => ({ ...banner, key })));
  const [popup, setPopup] = useState(values.promo_popup);
  const [offer, setOffer] = useState(values.special_offer);
  const [reviews, setReviews] = useState<readonly Review[]>(values.customer_reviews.map((review, key) => ({ ...review, key })));
  const set = (field: "eyebrow" | "title" | "text") => (e: React.ChangeEvent<HTMLInputElement>) => setOffer({ ...offer, [field]: e.target.value });
  const onSubmit = () => void submit({
    hero_banners: banners.map(({ imageUploadId, phoneImageUploadId, alt }) => ({ imageUploadId, phoneImageUploadId, alt })),
    promo_popup: popup,
    special_offer: offer,
    // A row left completely empty is not a comment.
    customer_reviews: reviews.filter((r) => r.quote.trim() || r.name.trim()).map(({ quote, name }) => ({ quote, name })),
  });
  return (
    <SectionCard id="home" title="Home page" description="The top banners, the pop-up, the special offers panel and the customer feedback shown on the home page." busy={busy} notice={notice} onSubmit={onSubmit}>
      <HeroBannersFields banners={banners} onChange={setBanners} library={library} error={errors["hero_banners"]?.[0]} />
      <PopupFields popup={popup} onChange={setPopup} library={library} error={errors["promo_popup"]?.[0]} />
      <fieldset className="space-y-4 border-t pt-4">
        <legend className="sr-only">Special offers banner</legend>
        <p aria-hidden className="text-sm font-medium">Special offers banner</p>
        <p className="text-xs text-neutral-600">It shows while at least one product has a discount, and hides by itself when none does.</p>
        <TextField label="Title" required maxLength={60} value={offer.title} onChange={set("title")} />
        <TextField label="Small heading" maxLength={40} value={offer.eyebrow} onChange={set("eyebrow")} hint="Above the title. Leave empty for none." />
        <TextField label="Text" maxLength={200} value={offer.text} onChange={set("text")} hint="Leave empty to show the biggest discount running now, e.g. “Up to 25% off selected frames and prints”. If you write your own, keep it true." />
        <OfferImage library={library} uploadId={offer.imageUploadId} onChange={(imageUploadId) => setOffer({ ...offer, imageUploadId })} />
        {imageUpload}
        <p className="text-xs text-red-700">{errors["special_offer"]?.[0] ?? null}</p>
      </fieldset>
      <ReviewsFields reviews={reviews} setReviews={setReviews} error={errors["customer_reviews"]?.[0]} />
    </SectionCard>
  );
}

function OfferImage({ library, uploadId, onChange }: { library: readonly ImageLibraryItemDto[]; uploadId: string | null; onChange: (uploadId: string | null) => void }) {
  const id = useId();
  const picked = library.find((image) => image.uploadId === uploadId);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">Image</label>
      <div className="mt-1 flex items-center gap-4">
        <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded bg-cream">{picked && <Image src={picked.url} alt="Banner image preview" fill sizes="112px" className="object-cover" />}</div>
        <select id={id} className="input" value={uploadId ?? ""} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Automatic: the most discounted product</option>
          {uploadId && !picked && <option value={uploadId}>Current image</option>}
          {library.map((image) => <option key={image.uploadId} value={image.uploadId}>{image.name}</option>)}
        </select>
      </div>
    </div>
  );
}

function ReviewsFields({ reviews, setReviews, error }: { reviews: readonly Review[]; setReviews: (reviews: readonly Review[]) => void; error: string | undefined }) {
  const edit = (key: number, change: Partial<CustomerReview>) => setReviews(reviews.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const moveUp = (i: number) => {
    const above = reviews[i - 1];
    const row = reviews[i];
    if (above && row) setReviews([...reviews.slice(0, i - 1), row, above, ...reviews.slice(i + 1)]);
  };
  const add = () => setReviews([...reviews, { key: Math.max(-1, ...reviews.map((r) => r.key)) + 1, quote: "", name: "" }]);
  return (
    <fieldset className="space-y-3 border-t pt-4">
      <legend className="sr-only">Customer feedback</legend>
      <p aria-hidden className="text-sm font-medium">Customer feedback</p>
      <p className="text-xs text-neutral-600">Add only real comments, with the customer&apos;s permission to show their name. The section is hidden while there are none.</p>
      {reviews.map((review, i) => (
        <div key={review.key} role="group" aria-label={`Comment ${i + 1}`} className="space-y-2 rounded-lg border p-3">
          <label className="block text-sm">What they said
            <textarea rows={3} maxLength={400} className="input mt-1" value={review.quote} onChange={(e) => edit(review.key, { quote: e.target.value })} />
          </label>
          <div className="flex items-end gap-1">
            <label className="flex-1 text-sm">Name
              <input maxLength={60} className="input mt-1" placeholder="e.g. Amanda P." value={review.name} onChange={(e) => edit(review.key, { name: e.target.value })} />
            </label>
            <button type="button" disabled={i === 0} onClick={() => moveUp(i)} aria-label={`Move comment ${i + 1} up`} className="grid h-10 w-10 place-items-center rounded hover:bg-neutral-100 disabled:opacity-30"><ArrowUp size={16} /></button>
            <button type="button" onClick={() => setReviews(reviews.filter((r) => r.key !== review.key))} aria-label={`Remove comment ${i + 1}`} className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50"><Trash2 size={16} /></button>
          </div>
        </div>
      ))}
      <button type="button" className="abtn-light" disabled={reviews.length >= MAX_CUSTOMER_REVIEWS} onClick={add}><Plus size={15} /> Add a comment</button>
      <p className="text-xs text-red-700">{error ?? null}</p>
    </fieldset>
  );
}
