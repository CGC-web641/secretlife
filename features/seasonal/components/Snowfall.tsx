"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Snowflake } from "lucide-react";
import { isChristmasSeason, readFlag, SNOW_OFF_FLAG, writeFlag } from "../christmas";

type Flake = { x: number; y: number; r: number; speed: number; sway: number; phase: number };

/** About one flake per 14 px of width, so phones get fewer than desktops. */
const flakeCount = (width: number) => Math.min(110, Math.max(30, Math.round(width / 14)));

function newFlake(width: number, height: number, top: boolean): Flake {
  return { x: Math.random() * width, y: top ? -10 : Math.random() * height, r: 1 + Math.random() * 2.5, speed: 25 + Math.random() * 45, sway: 8 + Math.random() * 18, phase: Math.random() * Math.PI * 2 };
}

/** Draws and moves the flakes on `canvas` until the returned function stops it. */
function animate(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => undefined;
  let flakes: Flake[] = [];
  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * ratio;
    canvas.height = window.innerHeight * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    flakes = Array.from({ length: flakeCount(window.innerWidth) }, () => newFlake(window.innerWidth, window.innerHeight, false));
  };
  let frame = 0;
  let last = performance.now();
  const step = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); // A tab coming back doesn't make the snow jump.
    last = now;
    const { innerWidth: w, innerHeight: h } = window;
    ctx.clearRect(0, 0, w, h);
    // White flakes with a soft blue-grey edge, so they show on the light pages as well as the dark ones.
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.strokeStyle = "rgba(110, 140, 170, 0.45)";
    ctx.lineWidth = 0.8;
    flakes.forEach((f, i) => {
      f.y += f.speed * dt;
      f.phase += dt;
      const x = f.x + Math.sin(f.phase) * f.sway;
      if (f.y - f.r > h) flakes[i] = newFlake(w, h, true);
      ctx.beginPath();
      ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
    frame = requestAnimationFrame(step);
  };
  resize();
  window.addEventListener("resize", resize);
  frame = requestAnimationFrame(step);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", resize);
  };
}

type SnowState = "hidden" | "on" | "off";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const listeners = new Set<() => void>();

/** Hidden outside the season and for visitors who ask for less motion; otherwise their on/off choice. */
function snowState(): SnowState {
  if (window.matchMedia?.(REDUCED_MOTION).matches || !isChristmasSeason(Date.now())) return "hidden";
  return readFlag(SNOW_OFF_FLAG) ? "off" : "on";
}
function subscribe(listener: () => void): () => void {
  const motion = window.matchMedia?.(REDUCED_MOTION);
  listeners.add(listener);
  motion?.addEventListener?.("change", listener);
  return () => {
    listeners.delete(listener);
    motion?.removeEventListener?.("change", listener);
  };
}
function setSnowOff(off: boolean): void {
  writeFlag(SNOW_OFF_FLAG, off);
  listeners.forEach((listener) => listener());
}

/**
 * Falling snow over the storefront until the end of 28 December (ADR 0035). It never blocks a
 * click, stays under dialogs and the cart, is left out for visitors who ask for less motion, and
 * has a button to stop it (remembered in this browser).
 */
export function Snowfall() {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Nothing in the server's HTML: the date, the motion setting and the choice are the browser's.
  const state = useSyncExternalStore(subscribe, snowState, (): SnowState => "hidden");

  useEffect(() => {
    if (state !== "on" || !canvas.current) return undefined;
    return animate(canvas.current);
  }, [state]);

  if (state === "hidden") return null;
  const toggle = () => setSnowOff(state === "on");
  return (
    <>
      {state === "on" && <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-[45] h-full w-full" />}
      <button type="button" onClick={toggle}
        className="fixed bottom-6 left-5 z-30 flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white/90 px-3 text-xs text-ink shadow-md backdrop-blur hover:bg-white">
        <Snowflake size={14} aria-hidden className="text-sky-700" />{state === "on" ? "Stop snow" : "Let it snow"}
      </button>
    </>
  );
}
