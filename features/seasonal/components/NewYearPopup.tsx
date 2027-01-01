"use client";

import { useEffect, useRef } from "react";
import { startFireworks, type FireworkScene } from "./fireworks";
import { NEW_YEAR_ENDS, NEW_YEAR_SEEN_FLAG, NEW_YEAR_STARTS } from "../new-year";
import styles from "./NewYearPopup.module.css";

type NewYearPopupProps = {
  /** Show window. Keep the +05:30 so it follows Sri Lankan time. */
  from?: string;
  until?: string;
  /** Change this key next year so returning visitors see it again. */
  storageKey?: string;
};

const SHOW_MS = 12_000;

// These numbers are positions inside the two SVG files. Change them only if the artwork changes.
const PORTRAIT: FireworkScene = {
  width: 800,
  height: 1080,
  clip: { x: 224, y: 274, w: 352, h: 472 },
  skies: [{ x: 285, y: 335, w: 230, h: 170 }],
  ground: 612,
  size: 105,
  every: 750,
  sparks: [
    { x: 90, y: 580, power: 420 },
    { x: 710, y: 490, power: 420 },
    { x: 606, y: 802, power: 230 },
    { x: 654, y: 774, power: 230 },
    { x: 702, y: 810, power: 230 },
  ],
};
const LANDSCAPE: FireworkScene = {
  width: 960,
  height: 560,
  clip: { x: 334, y: 174, w: 292, h: 222 },
  skies: [{ x: 390, y: 210, w: 180, h: 65 }],
  ground: 333,
  size: 66,
  every: 750,
  sparks: [
    { x: 130, y: 290, power: 340 },
    { x: 830, y: 230, power: 340 },
    { x: 805, y: 366, power: 190 },
    { x: 843, y: 343, power: 190 },
    { x: 882, y: 372, power: 190 },
  ],
};

/** The page behind the card: shells burst in the open space around it, not behind the text. */
function pageScene(w: number, h: number): FireworkScene {
  const small = w < 768;
  const side = Math.max(0, (w - 880) / 2);
  return {
    width: w,
    height: h,
    skies:
      small || side < 90
        ? [
            { x: w * 0.1, y: h * 0.05, w: w * 0.8, h: h * 0.08 },
            { x: w * 0.1, y: h * 0.88, w: w * 0.8, h: h * 0.06 },
          ]
        : [
            { x: side * 0.25, y: h * 0.14, w: side * 0.5, h: h * 0.5 },
            { x: w - side * 0.75, y: h * 0.14, w: side * 0.5, h: h * 0.5 },
            { x: w * 0.3, y: h * 0.05, w: w * 0.4, h: h * 0.08 },
          ],
    ground: h,
    size: small ? 92 : Math.min(230, Math.max(130, w * 0.125)),
    every: small ? 520 : 380,
  };
}

function wasSeen(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function markSeen(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // Storage blocked (private mode): the popup simply shows again next visit.
  }
}

export function NewYearPopup({
  from = NEW_YEAR_STARTS,
  until = NEW_YEAR_ENDS,
  storageKey = NEW_YEAR_SEEN_FLAG,
}: NewYearPopupProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLCanvasElement>(null);
  const art = useRef<HTMLCanvasElement>(null);
  const stop = useRef<() => void>(() => undefined);

  // Runs only in the browser, so the server and client HTML always match.
  useEffect(() => {
    const now = Date.now();
    const inSeason = now >= Date.parse(from) && now < Date.parse(until);
    if (!inSeason || wasSeen(storageKey)) return;

    if (!dialog.current?.open) dialog.current?.showModal();
    card.current?.focus(); // no focus ring on the button until the visitor uses Tab

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!calm.matches && page.current && art.current) {
      const stopPage = startFireworks(page.current, pageScene, SHOW_MS);
      const stopArt = startFireworks(
        art.current,
        () => (window.matchMedia("(max-width: 767px)").matches ? LANDSCAPE : PORTRAIT),
        SHOW_MS,
      );
      stop.current = () => {
        stopPage();
        stopArt();
      };
    }
    const onCalm = () => stop.current();
    calm.addEventListener("change", onCalm);
    return () => {
      calm.removeEventListener("change", onCalm);
      stop.current();
    };
  }, [from, until, storageKey]);

  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="new-year-title"
      onClose={() => {
        markSeen(storageKey);
        stop.current();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close(); // click outside the card
      }}
    >
      <canvas ref={page} className={styles.sky} aria-hidden="true" />
      <div ref={card} tabIndex={-1} className={styles.card}>
        <div className={styles.art}>
          <picture>
            <source media="(max-width: 767px)" srcSet="/new-year/new-year-landscape.svg" />
            <img src="/new-year/new-year-portrait.svg" alt="" />
          </picture>
          <canvas ref={art} aria-hidden="true" />
        </div>

        <div className={styles.body}>
          <p className={styles.eyebrow}>Welcome 2027</p>
          <h2 id="new-year-title" className={styles.title}>
            Happy New Year
          </h2>
          <span className={styles.rule} aria-hidden="true">
            <svg width="14" height="13" viewBox="0 0 24 22" fill="#7A2B36">
              <path d="M12 21S2 14.6 2 7.6C2 4 4.6 2 7.2 2 9.4 2 11 3.2 12 5c1-1.8 2.6-3 4.8-3C19.4 2 22 4 22 7.6 22 14.6 12 21 12 21z" />
            </svg>
          </span>
          <p className={styles.text}>
            From all of us at Secret Life, thank you for sharing your moments with us. We can&rsquo;t
            wait to frame the memories you make this year.
          </p>
          <button type="button" className={styles.button} onClick={close}>
            Thank you
          </button>
        </div>

        <button type="button" className={styles.close} onClick={close} aria-label="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </button>
      </div>
    </dialog>
  );
}
