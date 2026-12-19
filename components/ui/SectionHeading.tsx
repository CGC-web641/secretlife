import Link from "next/link";

/** Eyebrow and serif title, centred; with `href` the title moves left and the link sits on the right. */
export function SectionHeading({ eyebrow, title, href, cta = "View all", id }: { eyebrow?: string; title: string; href?: string; cta?: string; id?: string }) {
  return (
    <div className={`mb-8 md:mb-12 ${href ? "flex items-end justify-between gap-4" : "text-center"}`}>
      <div>
        {eyebrow && <p className="eyebrow mb-3.5">{eyebrow}</p>}
        <h2 id={id} className="h-display text-4xl md:text-5xl">{title}</h2>
      </div>
      {href && <Link href={href} className="shrink-0 border-b border-ink pb-1.5 pt-2 text-xs font-medium uppercase tracking-[0.26em] hover:border-burgundy hover:text-burgundy">{cta}</Link>}
    </div>
  );
}
