"use client";

import { useEffect, useRef, type RefObject } from "react";

type Star = { a: number; r: number; size: number; phase: number; pace: number; drift: number; tint: number; glint: boolean };
type Comet = { ring: number; a: number; v: number; tint: number };

const TINTS = ["255,255,255", "255,170,200", "255,214,178"];
const COMETS: Comet[] = [
  { ring: 0, a: 0.6, v: 0.34, tint: 1 },
  { ring: 1, a: 2.4, v: -0.24, tint: 0 },
  { ring: 1, a: 5.3, v: -0.24, tint: 2 },
  { ring: 2, a: 1.2, v: 0.17, tint: 1 },
  { ring: 2, a: 4.1, v: 0.17, tint: 0 },
];
const TAIL = 40;

/** Point lumineux dessiné une fois, puis recopié : bien moins coûteux qu'un flou par étoile. */
function sprite(rgb: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const halo = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  halo.addColorStop(0, `rgba(${rgb},1)`);
  halo.addColorStop(0.12, `rgba(${rgb},.95)`);
  halo.addColorStop(0.3, `rgba(${rgb},.26)`);
  halo.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = halo;
  g.fillRect(0, 0, 64, 64);
  return c;
}

function buildStars(count: number, core: number, reach: number): Star[] {
  return Array.from({ length: count }, (_, i) => {
    // Deux étoiles sur trois autour des orbites, le reste dispersé jusqu'aux bords
    const r = i % 3 ? core + (reach * 0.42 - core) * Math.sqrt(Math.random()) : reach * Math.sqrt(Math.random());
    const glint = i % 13 === 0;
    return {
      a: Math.random() * Math.PI * 2,
      r,
      size: glint ? 12 + Math.random() * 8 : 3.4 + Math.random() * 5,
      phase: Math.random() * Math.PI * 2,
      pace: 0.5 + Math.random() * 1.6,
      drift: 0.006 + Math.random() * 0.016,
      tint: i % 5 === 0 ? 1 : i % 7 === 0 ? 2 : 0,
      glint,
    };
  });
}

/** Points brillants autour de Sofia : étoiles qui scintillent et comètes qui suivent les orbites. */
export function Cosmos({ stage, className }: { stage: RefObject<HTMLElement | null>; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const host = cv?.parentElement;
    const centre = stage.current;
    const g = cv?.getContext("2d");
    if (!cv || !host || !centre || !g) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const sprites = TINTS.map(sprite);
    const comets = COMETS.map((c) => ({ ...c }));
    const aim = { x: 0, y: 0 };
    const pos = { x: 0, y: 0 };
    let stars: Star[] = [];
    let rings: number[] = [];
    let [w, h, cx, cy] = [0, 0, 0, 0];
    let born = 0;
    let raf = 0;
    let last = 0;
    let time = 0;

    const dot = (tint: number, x: number, y: number, size: number, alpha: number) => {
      g.globalAlpha = alpha;
      g.drawImage(sprites[tint], x - size, y - size, size * 2, size * 2);
    };

    const draw = () => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.globalCompositeOperation = "lighter";
      pos.x += (aim.x - pos.x) * 0.06;
      pos.y += (aim.y - pos.y) * 0.06;
      const outer = rings[rings.length - 1] || 1;
      // Les étoiles partent de Sofia quand la section arrive à l'écran
      const open = still ? 1 : 1 - Math.pow(1 - Math.min(1, born / 1.8), 3);

      for (const s of stars) {
        const a = s.a + time * s.drift;
        const r = s.r * open;
        const depth = s.size * 0.9;
        const x = cx + Math.cos(a) * r + pos.x * depth;
        const y = cy + Math.sin(a) * r + pos.y * depth;
        if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
        const blink = still ? 0.7 : 0.26 + 0.74 * Math.pow(0.5 + 0.5 * Math.sin(time * s.pace + s.phase), 2);
        // Plus discret loin des orbites : le texte reste facile à lire
        const calm = Math.max(0.26, Math.min(1, 1.9 - s.r / outer));
        const alpha = blink * calm * open;
        dot(s.tint, x, y, s.size, alpha);
        if (s.glint) {
          g.globalAlpha = alpha * 0.75;
          g.drawImage(sprites[s.tint], x - s.size * 1.9, y - 0.9, s.size * 3.8, 1.8);
          g.drawImage(sprites[s.tint], x - 0.9, y - s.size * 1.9, 1.8, s.size * 3.8);
        }
      }

      if (!still) {
        for (const c of comets) {
          const r = rings[c.ring];
          if (!r) continue;
          const head = c.a + time * c.v;
          const step = (Math.sign(c.v) * 4.5) / r;
          for (let i = TAIL; i >= 0; i -= 1) {
            const k = 1 - i / TAIL;
            const a = head - i * step;
            dot(c.tint, cx + Math.cos(a) * r * open, cy + Math.sin(a) * r * open, i ? 2 + k * 5.5 : 15, (i ? k * 0.55 : 1) * open);
          }
        }
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    };

    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (ms - last) / 1000 || 0);
      last = ms;
      time += dt;
      born += dt;
      draw();
    };

    const measure = () => {
      const box = host.getBoundingClientRect();
      const mid = centre.getBoundingClientRect();
      w = box.width;
      h = box.height;
      cx = mid.left - box.left + mid.width / 2;
      cy = mid.top - box.top + mid.height / 2;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      rings = [...centre.querySelectorAll<HTMLElement>("[data-ring]")].map((e) => e.offsetWidth / 2).filter(Boolean);
      const reach = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
      stars = buildStars(Math.round(Math.min(330, Math.max(130, (w * h) / 4200))), mid.width * 0.15, reach);
      draw();
    };

    const size = new ResizeObserver(measure);
    size.observe(host);
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting && !still) raf = requestAnimationFrame(loop);
    });
    seen.observe(centre);
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const box = host.getBoundingClientRect();
      aim.x = 1 - ((e.clientX - box.left) / box.width) * 2;
      aim.y = 1 - ((e.clientY - box.top) / box.height) * 2;
    };
    if (!still) host.addEventListener("pointermove", move);
    return () => {
      cancelAnimationFrame(raf);
      size.disconnect();
      seen.disconnect();
      host.removeEventListener("pointermove", move);
    };
  }, [stage]);

  return <canvas ref={ref} className={className} aria-hidden />;
}
