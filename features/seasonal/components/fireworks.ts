/**
 * Small canvas firework engine. No dependencies.
 * It draws in "scene" units, so the artwork's own coordinates can be used directly.
 */
export type FireworkScene = {
  /** Size of the drawing area in scene units. It is scaled like CSS object-fit: cover. */
  width: number;
  height: number;
  /** Shells are only visible inside this box (the picture in the frame). */
  clip?: { x: number; y: number; w: number; h: number };
  /** Areas where shells may burst. Each launch picks the next one in turn. */
  skies: { x: number; y: number; w: number; h: number }[];
  /** Height that rockets rise from. */
  ground: number;
  /** Burst radius in scene units. */
  size: number;
  /** Average time between launches, in ms. */
  every: number;
  /** Points that crackle and spit sparks (firecracker ends, sparklers). */
  sparks?: { x: number; y: number; power: number }[];
};

type Particle = {
  x: number; y: number; vx: number; vy: number;
  age: number; life: number; width: number; color: string;
  gravity: number; drag: number; free: boolean; twinkle: boolean;
  trail: number[];
};
type Flash = { x: number; y: number; age: number };
type Rocket = { x: number; y: number; fromY: number; toY: number; age: number; time: number };

const COLORS = ["#FFD27A", "#FFF1CF", "#FF7F8B", "#E8414B", "#F2B45C"];
const MAX_PARTICLES = 1400;
const TRAIL_POINTS = 12;
const FLASH_MS = 420;
const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;

/** Starts the show and returns a function that stops it and clears the canvas. */
export function startFireworks(
  canvas: HTMLCanvasElement,
  getScene: (cssWidth: number, cssHeight: number) => FireworkScene,
  durationMs: number,
): () => void {
  const maybeCtx = canvas.getContext("2d");
  if (!maybeCtx) return () => undefined;
  const ctx: CanvasRenderingContext2D = maybeCtx;

  let scene: FireworkScene;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    scene = getScene(w, h);
    scale = Math.max(canvas.width / scene.width, canvas.height / scene.height);
    offsetX = (canvas.width - scene.width * scale) / 2;
    offsetY = (canvas.height - scene.height * scale) / 2;
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  let rockets: Rocket[] = [];
  let particles: Particle[] = [];
  let flashes: Flash[] = [];
  let turn = Math.floor(Math.random() * 3);
  let elapsed = 0;
  let nextLaunch = 150;
  let last = performance.now();
  let frame = 0;

  function launch() {
    const { skies, ground } = scene;
    const sky = skies[turn++ % skies.length];
    if (!sky) return;
    rockets.push({
      x: sky.x + Math.random() * sky.w,
      y: ground,
      fromY: ground,
      toY: sky.y + Math.random() * sky.h,
      age: 0,
      time: between(520, 800),
    });
  }

  function burst(x: number, y: number) {
    const kind = pick(["round", "round", "double", "willow", "heart"] as const);
    const color = kind === "willow" ? "#FFD27A" : kind === "heart" ? "#FF6674" : pick(COLORS);
    const inner = pick(COLORS);
    const count = kind === "heart" ? 60 : kind === "willow" ? 72 : 90;
    flashes.push({ x, y, age: 0 });
    const reach = scene.size * between(0.8, 1.15);
    const drag = kind === "willow" ? 1.5 : 2.4;
    for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
      const a = (i / count) * Math.PI * 2;
      let vx: number;
      let vy: number;
      if (kind === "heart") {
        vx = (16 * Math.sin(a) ** 3) / 17;
        vy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17;
      } else {
        const ring = kind === "double" && i % 3 === 0 ? 0.45 : Math.sqrt(between(0.35, 1));
        vx = Math.cos(a) * ring;
        vy = Math.sin(a) * ring;
      }
      particles.push({
        x, y,
        vx: vx * reach * drag,
        vy: vy * reach * drag,
        age: 0,
        life: kind === "willow" ? between(1800, 2500) : between(1200, 1900),
        width: scene.size * 0.018,
        color: kind === "double" && i % 3 === 0 ? inner : color,
        gravity: scene.size * (kind === "willow" ? 0.62 : 0.34),
        drag,
        free: false,
        twinkle: kind !== "heart" && i % 2 === 0,
        trail: [x, y],
      });
    }
  }

  function crackle(dt: number) {
    for (const s of scene.sparks ?? []) {
      // Uneven timing is what makes it read as crackling.
      const rate = (Math.sin(elapsed / 90 + s.x) > 0.2 ? 0.2 : 0.06) * dt;
      const n = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
      for (let i = 0; i < n && particles.length < MAX_PARTICLES; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = between(0.4, 1) * s.power;
        particles.push({
          x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          age: 0, life: between(220, 560), width: 3,
          color: pick(["#FFF6DC", "#FFD27A", "#FFB04A"]),
          gravity: s.power * 1.6, drag: 1.2, free: true, twinkle: false, trail: [s.x, s.y],
        });
      }
    }
  }

  function line(p: Particle) {
    const left = 1 - p.age / p.life;
    const blink = p.twinkle && left < 0.4 && Math.random() < 0.4 ? 0.2 : 1;
    const alpha = Math.min(1, left * 1.7) * blink;
    const pts = p.trail;
    ctx.strokeStyle = p.color;
    // Long faint tail first, then a short bright head.
    for (const [from, a, w] of [[0, 0.38, 0.8], [Math.max(0, pts.length - 8), 1, 1.15]] as const) {
      ctx.globalAlpha = alpha * a;
      ctx.lineWidth = p.width * w * (0.55 + left * 0.45);
      ctx.beginPath();
      ctx.moveTo(pts[from] ?? p.x, pts[from + 1] ?? p.y);
      for (let i = from + 2; i < pts.length; i += 2) ctx.lineTo(pts[i] ?? p.x, pts[i + 1] ?? p.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }

  /** A soft local glow at the burst. Kept small and dim: the whole screen must never flash. */
  function glow(f: Flash) {
    const k = f.age / FLASH_MS;
    const radius = scene.size * (0.35 + k * 0.6);
    const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, radius);
    g.addColorStop(0, "rgba(255, 226, 160, 0.5)");
    g.addColorStop(1, "rgba(255, 200, 110, 0)");
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = g;
    ctx.fillRect(f.x - radius, f.y - radius, radius * 2, radius * 2);
  }

  function step(now: number) {
    const dt = Math.min(now - last, 50);
    last = now;
    elapsed += dt;
    const t = dt / 1000;

    if (elapsed < durationMs) {
      nextLaunch -= dt;
      if (nextLaunch <= 0) {
        launch();
        nextLaunch = scene.every * between(0.6, 1.4);
      }
      crackle(dt);
    }

    for (const r of rockets) {
      r.age += dt;
      const k = Math.min(r.age / r.time, 1);
      r.y = r.fromY + (r.toY - r.fromY) * (1 - (1 - k) ** 2);
      if (k === 1) burst(r.x, r.y);
    }
    rockets = rockets.filter((r) => r.age < r.time);

    for (const p of particles) {
      p.age += dt;
      const slow = Math.exp(-p.drag * t);
      p.vx *= slow;
      p.vy = p.vy * slow + p.gravity * t;
      p.x += p.vx * t;
      p.y += p.vy * t;
      p.trail.push(p.x, p.y);
      const max = (p.free ? 4 : TRAIL_POINTS) * 2;
      if (p.trail.length > max) p.trail.splice(0, p.trail.length - max);
    }
    for (const f of flashes) f.age += dt;
    flashes = flashes.filter((f) => f.age < FLASH_MS);
    particles = particles.filter((p) => p.age < p.life);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalCompositeOperation = "lighter";

    ctx.save();
    if (scene.clip) {
      ctx.beginPath();
      ctx.rect(scene.clip.x, scene.clip.y, scene.clip.w, scene.clip.h);
      ctx.clip();
    }
    for (const f of flashes) glow(f);
    ctx.strokeStyle = "#FFE7A8";
    ctx.lineWidth = scene.size * 0.016;
    for (const r of rockets) {
      const left = 1 - r.age / r.time;
      ctx.globalAlpha = 0.35 + left * 0.5;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x, r.y + scene.size * (0.08 + left * 0.3));
      ctx.stroke();
    }
    for (const p of particles) if (!p.free) line(p);
    ctx.restore();
    for (const p of particles) if (p.free) line(p);
    ctx.globalAlpha = 1;

    if (elapsed < durationMs || rockets.length > 0 || particles.length > 0) {
      frame = requestAnimationFrame(step);
    }
  }
  frame = requestAnimationFrame(step);

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
}
