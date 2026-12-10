import Link from "next/link";

export function SectionHeading({ eyebrow, title, href, cta = "View all", id }: { eyebrow?: string; title: string; href?: string; cta?: string; id?: string }) {
  return (
    <div className="mb-10 text-center">
      {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
      <h2 id={id} className="h-display text-xl md:text-2xl">{title}</h2>
      {href && <Link href={href} className="mt-2 inline-flex min-h-10 items-center text-xs uppercase tracking-[0.2em] link-underline">{cta}</Link>}
    </div>
  );
}
