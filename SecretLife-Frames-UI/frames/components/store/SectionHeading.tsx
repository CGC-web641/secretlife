import Link from "next/link";

export function SectionHeading({ eyebrow, title, href, cta = "View all" }: { eyebrow?: string; title: string; href?: string; cta?: string }) {
  return (
    <div className="mb-10 text-center">
      {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
      <h2 className="h-display text-xl md:text-2xl">{title}</h2>
      {href && <Link href={href} className="mt-4 inline-block text-xs uppercase tracking-[0.2em] link-underline">{cta}</Link>}
    </div>
  );
}
