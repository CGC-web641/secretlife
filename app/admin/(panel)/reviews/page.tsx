import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/admin";
import { ReviewModeration, reviewDate, Stars, starsLabel } from "@/features/reviews";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { REVIEW_STATUSES } from "@/shared/schemas/reviews";
import { setReviewHiddenAction } from "./actions";

export const metadata: Metadata = { title: "Reviews" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (value: string | string[] | undefined): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);

export default async function ReviewsPage({ searchParams }: Props) {
  await requireAdminPage(["owner"]);
  const params = await searchParams;
  const status = one(params["status"]);
  const rating = one(params["rating"]);
  const cursor = one(params["cursor"]);
  const filters = { ...(status ? { status } : {}), ...(rating ? { rating } : {}) };
  const page = await loadAsAdmin((container, rc) => container.reviews.admin.search(rc, { ...filters, ...(cursor ? { cursor } : {}) }));
  return (
    <>
      <PageHeader title="Reviews" subtitle="Star ratings customers left on products. They show at once; hide any that break the rules. To stop someone reviewing, ban them in Customers. Owners only." />
      <form method="get" className="card mb-4 flex flex-wrap items-end gap-3 p-4" aria-label="Filter reviews">
        <div>
          <label htmlFor="review-status" className="block text-sm font-medium">Status</label>
          <select id="review-status" name="status" defaultValue={status ?? ""} className="mt-1 rounded-lg border px-3 py-2 text-sm">
            <option value="">Any</option>
            {REVIEW_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="review-rating" className="block text-sm font-medium">Stars</label>
          <select id="review-rating" name="rating" defaultValue={rating ?? ""} className="mt-1 rounded-lg border px-3 py-2 text-sm">
            <option value="">Any</option>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{starsLabel(n)}</option>)}
          </select>
        </div>
        <button type="submit" className="abtn-dark">Filter</button>
      </form>
      <ul className="space-y-3" aria-label="Reviews, newest first">
        {page.items.map((r) => (
          <li key={r.id} className="card flex flex-wrap items-start justify-between gap-4 p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <Stars rating={r.rating} /><span className="sr-only">{starsLabel(r.rating)}</span>
                {/* A full page load: shop pages need the shop CSP (ADR 0038). */}
                {r.product.slug ? <a href={`/products/${r.product.slug}#reviews`} className="font-medium hover:underline">{r.product.name}</a> : <span className="font-medium">{r.product.name}</span>}
                <span className="text-neutral-600">by <Link href={`/admin/customers/${r.customerId}`} className="hover:underline">{r.authorName}</Link></span>
                {r.verifiedBuyer && <span className="rounded bg-sage-soft px-2 py-0.5 text-xs text-sage-deep">Verified buyer</span>}
                {r.status === "hidden" && <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs">Hidden</span>}
                {r.authorBanned && <span className="rounded bg-blush-soft px-2 py-0.5 text-xs text-blush-deep">Author banned</span>}
                <time dateTime={r.date} className="text-xs text-neutral-600">{reviewDate(r.date)}</time>
              </div>
              {r.comment ? <p className="whitespace-pre-line text-sm">{r.comment}</p> : <p className="text-sm italic text-neutral-600">Stars only, no words.</p>}
            </div>
            <ReviewModeration reviewId={r.id} status={r.status} setHidden={setReviewHiddenAction} />
          </li>
        ))}
        {page.items.length === 0 && <li className="card p-6 text-center text-sm text-neutral-600">No reviews match.</li>}
      </ul>
      {page.nextCursor && <Link href={`?${new URLSearchParams({ ...filters, cursor: page.nextCursor }).toString()}`} className="abtn-light mt-4">Older reviews</Link>}
    </>
  );
}
