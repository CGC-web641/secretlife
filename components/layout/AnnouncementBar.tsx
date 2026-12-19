import { formatLkr } from "@/shared/format";

/** One quiet line above the header: the live free-delivery threshold, or the proof promise on phones. */
export function AnnouncementBar({ freeDeliveryCents }: { freeDeliveryCents: number }) {
  const dash = <span aria-hidden className="hidden opacity-50 md:inline">—</span>;
  return (
    <section aria-label="Announcements" className="flex items-center justify-center gap-7 bg-ink px-4 py-[11px] text-center text-[10px] uppercase tracking-[0.18em] text-ivory md:text-[11px] md:tracking-[0.24em]">
      {dash}
      <p className="md:hidden">Free digital proof before every print</p>
      <p className="hidden md:block">Free island-wide delivery on orders over {formatLkr(freeDeliveryCents).replace(/\.00$/, "")}</p>
      {dash}
    </section>
  );
}
