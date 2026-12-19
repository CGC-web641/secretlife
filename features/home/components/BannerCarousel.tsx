"use client";
import { getImageProps } from "next/image";
import { useState } from "react";
import type { Banner } from "../banners";

/** Phones get the 4:5 artwork and wider screens the landscape one; the browser downloads only one. */
function BannerPicture({ banner, first }: { banner: Banner; first: boolean }) {
  const { alt, desktop, mobile } = banner;
  const { props: wide } = getImageProps({ ...desktop, alt, sizes: "(min-width: 1440px) 1440px, 100vw" });
  // Only the first slide is the page's LCP image, so only it skips lazy loading.
  const { props: phone } = getImageProps({ ...mobile, alt, sizes: "100vw", ...(first ? { loading: "eager", fetchPriority: "high" } as const : {}) });
  return (
    <picture>
      <source media="(min-width: 640px)" srcSet={wide.srcSet} sizes={wide.sizes} width={desktop.width} height={desktop.height} />
      <img {...phone} alt={alt} className="mx-auto h-auto w-full max-w-[1440px]" />
    </picture>
  );
}

/** The client's banners, shown whole with nothing on top. It never moves by itself; the buttons change the slide. */
export function BannerCarousel({ banners }: { banners: readonly Banner[] }) {
  const [current, setCurrent] = useState(0);
  if (banners.length === 0) return null;
  return (
    <section aria-label="Promotions" className="bg-ink">
      {banners.map((banner, i) => (
        <div key={banner.desktop.src} hidden={i !== current}><BannerPicture banner={banner} first={i === 0} /></div>
      ))}
      {banners.length > 1 && (
        <div className="flex justify-center gap-2.5 py-1">
          {banners.map((banner, i) => (
            <button key={banner.desktop.src} type="button" onClick={() => setCurrent(i)} aria-label={`Show banner ${i + 1} of ${banners.length}`} aria-current={i === current ? "true" : undefined} className="group grid h-7 w-7 place-items-center text-ivory">
              <span className={`h-0.5 w-7 ${i === current ? "bg-ivory" : "bg-stone group-hover:bg-line"}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
