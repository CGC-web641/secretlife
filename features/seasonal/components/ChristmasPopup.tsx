"use client";

import { useEffect, useRef } from "react";
import { GREETING_SEEN_FLAG, isChristmasSeason, readFlag, writeFlag } from "../christmas";
import styles from "./ChristmasPopup.module.css";

/**
 * "Merry Christmas", once per visitor, on any storefront page during the season (ADR 0035). The
 * designer's pop-up: a native modal <dialog> (Esc, focus and the backdrop come with it). The home
 * page pop-up waits while it is open.
 */
export function ChristmasPopup() {
  const ref = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);

  // Runs only in the browser, so the server and client HTML always match.
  useEffect(() => {
    if (isChristmasSeason(Date.now()) && !readFlag(GREETING_SEEN_FLAG) && !ref.current?.open) {
      ref.current?.showModal();
      card.current?.focus(); // no focus ring on the button until the visitor uses Tab
    }
  }, []);

  const close = () => ref.current?.close();

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="christmas-title"
      onClose={() => writeFlag(GREETING_SEEN_FLAG, true)}
      onClick={(e) => {
        if (e.target === e.currentTarget) close(); // click outside the card
      }}
    >
      <div ref={card} tabIndex={-1} className={styles.card}>
        <picture className={styles.art}>
          <source media="(max-width: 767px)" srcSet="/christmas/christmas-landscape.svg" />
          <img src="/christmas/christmas-portrait.svg" alt="" />
        </picture>

        <div className={styles.body}>
          <p className={styles.eyebrow}>Season&rsquo;s greetings</p>
          <h2 id="christmas-title" className={styles.title}>
            Merry Christmas
          </h2>
          <span className={styles.rule} aria-hidden="true">
            <svg width="14" height="13" viewBox="0 0 24 22" fill="#7A2B36">
              <path d="M12 21S2 14.6 2 7.6C2 4 4.6 2 7.2 2 9.4 2 11 3.2 12 5c1-1.8 2.6-3 4.8-3C19.4 2 22 4 22 7.6 22 14.6 12 21 12 21z" />
            </svg>
          </span>
          <p className={styles.text}>
            From all of us at Secret Life, thank you for letting us frame your memories this year.
            Wishing you and your loved ones a joyful Christmas.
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
