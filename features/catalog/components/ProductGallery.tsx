"use client";
import Image from "next/image";
import { useState } from "react";
import type { ImageDto } from "@/shared/catalog";

export function ProductGallery({ images, name }: { images: readonly ImageDto[]; name: string }) {
  const [active, setActive] = useState(0);
  return (
    <div className="flex flex-col-reverse gap-3 md:flex-row">
      <div className="flex gap-3 md:flex-col">
        {images.map((image, i) => (
          <button key={image.url + i} onClick={() => setActive(i)} aria-label={`View image ${i + 1}`} aria-pressed={i === active}
            className={`relative h-[90px] w-[72px] shrink-0 overflow-hidden bg-cream border ${i === active ? "border-ink" : "border-transparent opacity-70 hover:opacity-100"}`}>
            <Image src={image.url} alt="" fill sizes="72px" className="object-cover" />
          </button>
        ))}
      </div>
      <div className="relative aspect-[4/5] flex-1 overflow-hidden bg-cream">
        {images[active] && <Image src={images[active].url} alt={images[active].alt || `${name} — image ${active + 1}`} fill preload sizes="(min-width:768px) 45vw, 100vw" className="object-cover" />}
      </div>
    </div>
  );
}
