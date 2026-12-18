"use client";
import { LIMITS, seoWarnings } from "@/shared/schemas/catalog";

export const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, LIMITS.slug.max);
/** Empty text boxes are sent as null ("use the default"). */
export const orNull = (s: string): string | null => (s.trim() === "" ? null : s);

/** Field error under an input, tied to it with aria-describedby. */
export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return message ? <p id={id} className="mt-1 text-xs text-red-700">{message}</p> : null;
}

/**
 * Shown when the URL handle of something already live changes: the server keeps the old link
 * working with a permanent (308) redirect, so customers' bookmarks and search results still land.
 */
export function SlugChangeNotice({ live, saved, current, base }: { live: boolean; saved: string; current: string; base: string }) {
  if (!live || saved === "" || saved === current) return null;
  return (
    <p role="status" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
      Slug changed: a redirect will be created from {base}{saved} to {base}{current}.
    </p>
  );
}

/** SEO title and description with live character counters and length advice (warnings never block saving). */
export function SeoFields({ idPrefix, title, description, onChange, errors }: {
  idPrefix: string;
  title: string;
  description: string;
  onChange: (next: { title: string; description: string }) => void;
  errors?: { title?: string | undefined; description?: string | undefined };
}) {
  const warn = seoWarnings({ seoTitle: title, seoDescription: description });
  const { advisedMax: titleMax } = LIMITS.seoTitle;
  const { advisedMin, advisedMax } = LIMITS.seoDescription;
  const titleId = `${idPrefix}-seo-title`, descId = `${idPrefix}-seo-desc`;
  return (
    <fieldset className="space-y-4 rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium">Search listing <span className="font-normal text-neutral-600">(optional: defaults to the name and description)</span></legend>
      <div>
        <div className="flex items-baseline justify-between"><label htmlFor={titleId} className="label">SEO title</label><span className={`text-xs tabular-nums ${title.length > titleMax ? "text-amber-700" : "text-neutral-600"}`}>{title.length}/{titleMax}</span></div>
        <input id={titleId} className="input" maxLength={LIMITS.seoTitle.max} value={title} aria-describedby={`${titleId}-hint`} onChange={(e) => onChange({ title: e.target.value, description })} />
        <p id={`${titleId}-hint`} className={`mt-1 text-xs ${warn.seoTitle ? "text-amber-700" : "text-neutral-600"}`}>{errors?.title ?? warn.seoTitle ?? `Up to ${titleMax} characters show in search results.`}</p>
      </div>
      <div>
        <div className="flex items-baseline justify-between"><label htmlFor={descId} className="label">SEO description</label><span className={`text-xs tabular-nums ${warn.seoDescription ? "text-amber-700" : "text-neutral-600"}`}>{description.length}/{advisedMax}</span></div>
        <textarea id={descId} rows={3} className="input" maxLength={LIMITS.seoDescription.max} value={description} aria-describedby={`${descId}-hint`} onChange={(e) => onChange({ title, description: e.target.value })} />
        <p id={`${descId}-hint`} className={`mt-1 text-xs ${warn.seoDescription ? "text-amber-700" : "text-neutral-600"}`}>{errors?.description ?? warn.seoDescription ?? `Aim for ${advisedMin}–${advisedMax} characters.`}</p>
      </div>
    </fieldset>
  );
}
