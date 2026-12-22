"use client";
import { getImageProps } from "next/image";
import { useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import type { Banner } from "../banners";

const WIDE = { width: 1200, height: 628 };
const PHONE = { width: 1080, height: 1350 };
const SWIPE_PX = 40;

/** Phones get the 4:5 picture and wider screens the landscape one; the browser downloads only one. */
function BannerPicture({ banner: { alt, url, phoneUrl }, first }: { banner: Banner; first: boolean }) {
  const { props: wide } = getImageProps({ src: url, ...WIDE, alt, sizes: "100vw" });
  // Only the first slide is the page's LCP image, so only it skips lazy loading.
  const { props: phone } = getImageProps({ src: phoneUrl ?? url, ...PHONE, alt, sizes: phoneUrl ? "100vw" : "240vw", ...(first ? { loading: "eager", fetchPriority: "high" } as const : {}) });
  return (
    <picture>
      <source media="(min-width: 640px)" srcSet={wide.srcSet} sizes={wide.sizes} width={WIDE.width} height={WIDE.height} />
      <img {...phone} alt={alt} draggable={false} className="h-full w-full object-cover" />
    </picture>
  );
}

/** The active dot: a ring that fills while the slide is shown. When it is full, `onDone` moves on. Still for people who ask for less motion. */
function ProgressRing({ paused, onDone }: { paused: boolean; onDone: () => void }) {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 -rotate-90" fill="none" strokeWidth="2" aria-hidden>
      <circle cx="8" cy="8" r="6" className="stroke-ivory/40 motion-reduce:stroke-ivory" />
      <circle cx="8" cy="8" r="6" pathLength={1} strokeDasharray="1" strokeLinecap="round" onAnimationEnd={onDone} data-testid="slide-progress"
        className="stroke-ivory motion-safe:animate-slide-progress group-hover/hero:[animation-play-state:paused] group-has-[:focus-visible]/hero:[animation-play-state:paused]"
        style={paused ? { animationPlayState: "paused" } : undefined} />
    </svg>
  );
}

/**
 * The home page's big pictures, with a thin tint over them. Several slides change by themselves, in
 * order; hovering, keyboard focus or the pause button stops that (WCAG 2.2.2).
 */
export function BannerCarousel({ banners }: { banners: readonly Banner[] }) {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  if (banners.length === 0) return null;
  const many = banners.length > 1;
  const move = (by: number) => setCurrent((i) => (i + by + banners.length) % banners.length);
  const onTouchEnd = (e: React.TouchEvent) => {
    const dx = (e.changedTouches[0]?.clientX ?? 0) - (touchX.current ?? 0);
    if (many && touchX.current !== null && Math.abs(dx) > SWIPE_PX) move(dx < 0 ? 1 : -1);
    touchX.current = null;
  };
  return (
    <section aria-label="Promotions" aria-roledescription={many ? "carousel" : undefined} className="group/hero relative aspect-[4/5] overflow-hidden bg-ink sm:aspect-[1200/628]"
      onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }} onTouchEnd={onTouchEnd}>
      {banners.map((banner, i) => (
        <div key={`${i}-${banner.url}`} className={`absolute inset-0 transition-[opacity,visibility] duration-700 ${i === current ? "" : "invisible opacity-0"}`}>
          <BannerPicture banner={banner} first={i === 0} />
        </div>
      ))}
      {/* A thin, even tint deepens the picture and keeps the dots readable. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-ink/[0.16]" />
      {many && (
        <div className="absolute bottom-3 right-3 flex items-center text-ivory [filter:drop-shadow(0_0_3px_rgb(30_27_25/0.8))] md:bottom-7 md:right-24">
          {banners.map((banner, i) => (
            <button key={`${i}-${banner.url}`} type="button" onClick={() => setCurrent(i)} aria-label={`Show banner ${i + 1} of ${banners.length}`} aria-current={i === current ? "true" : undefined} className="group/dot grid h-7 w-7 place-items-center">
              {i === current ? <ProgressRing key={current} paused={paused} onDone={() => move(1)} /> : <span className="h-2 w-2 rounded-full bg-ivory/70 transition group-hover/dot:bg-ivory" />}
            </button>
          ))}
          <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? "Play the banners" : "Pause the banners"} className="grid h-7 w-7 place-items-center motion-reduce:hidden">
            {paused ? <Play size={13} fill="currentColor" aria-hidden /> : <Pause size={13} fill="currentColor" aria-hidden />}
          </button>
        </div>
      )}
    </section>
  );
}
