"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useInView, useReducedMotion, useScroll, useSpring, type UseScrollOptions } from "framer-motion";
import type { LandingCopy } from "@/lib/employes-types";

type Token = { w: string; hot: boolean; i: number };

/** « | » ouvre la seconde teinte, « *mots* » les met en lumière. */
function parse(text: string): Token[][] {
  let i = 0;
  return text.split("|").map((part) =>
    part.split(/(\*[^*]+\*)/).filter((s) => s.trim()).flatMap((seg) => {
      const hot = seg.startsWith("*");
      return (hot ? seg.slice(1, -1) : seg).trim().split(" ").map((w) => ({ w, hot, i: i++ }));
    }),
  );
}

/** Titre en deux teintes dont les mots montent un par un. Le texte reste lisible tel quel par Google et les lecteurs d'écran. */
export function Words({ text }: { text: string }) {
  return parse(text).map((tone, k) => (
    <span key={k} className={k ? "em-tone em-dim" : "em-tone"}>
      {tone.map((t) => (
        <span key={t.i}>{t.i > 0 && " "}<span className={t.hot ? "em-word em-hot" : "em-word"}><span style={{ "--i": t.i } as CSSProperties}>{t.w}</span></span></span>
      ))}
    </span>
  ));
}

/** Écrit dans --p (0 à 1) l'avancée du bloc à l'écran. Sans JavaScript ou en mouvement réduit, --p vaut 1. */
export function useProgress(ref: RefObject<HTMLElement | null>, offset: UseScrollOptions["offset"]) {
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset });
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 28 });
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    const paint = (v: number) => el.style.setProperty("--p", Math.min(1, Math.max(0, v)).toFixed(4));
    paint(p.get());
    const stop = p.on("change", paint);
    return () => { stop(); el.style.removeProperty("--p"); };
  }, [p, reduced, ref]);
}

/** Les 7 jours : un escalier de cartes, relié par un trait de lumière qui suit le défilement. */
export function Staircase({ steps, status }: { steps: LandingCopy["steps"]; status: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useProgress(ref, ["start 0.75", "end 0.8"]);
  const n = steps.items.length;
  return (
    <div ref={ref} className="em-stairs" style={{ "--n": n } as CSSProperties}>
      <ol>
        {steps.items.map((s, i) => (
          <li key={s.title} style={{ "--k": i } as CSSProperties}>
            <article>
              <p className="em-stair-when">{s.when}</p>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </article>
            <span className="em-link" aria-hidden><i /><b /></span>
          </li>
        ))}
      </ol>
      <div className="em-stair-end">
        <div>
          <p className="em-stair-big">{steps.end.big}</p>
          <p className="em-muted">{steps.end.note}</p>
        </div>
        <p className="em-stair-live">
          <Image src="/sofia/sofia-visage.webp" alt="" width={44} height={44} className="em-face" />
          <span><strong>Sofia</strong>{status}</span>
        </p>
      </div>
    </div>
  );
}

/** Ajoute .is-in quand le bloc arrive à l'écran (titres animés). */
export function OnView({ as: Tag = "h2", id, className, amount = 0.6, children }: { as?: "h2" | "div"; id?: string; className?: string; amount?: number; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement & HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount });
  return <Tag ref={ref} id={id} className={`${className ?? ""} em-reveal${seen ? " is-in" : ""}`}>{children}</Tag>;
}

/** Grille de carreaux qui s'allument, et qui suivent la souris. */
export function LitGrid() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const host = cv?.parentElement;
    const ctx = cv?.getContext("2d");
    if (!cv || !host || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const S = 56;
    let cols = 0;
    let rows = 0;
    let lit = new Float32Array(0);
    let raf = 0;
    let last = 0;
    let spawn = 0;
    let visible = false;
    const paint = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.strokeStyle = "rgba(255,255,255,.07)";
      ctx.beginPath();
      for (let x = 0; x <= cols; x++) { ctx.moveTo(x * S + 0.5, 0); ctx.lineTo(x * S + 0.5, rows * S); }
      for (let y = 0; y <= rows; y++) { ctx.moveTo(0, y * S + 0.5); ctx.lineTo(cols * S, y * S + 0.5); }
      ctx.stroke();
      lit.forEach((v, i) => {
        if (v < 0.01) return;
        ctx.fillStyle = `rgba(255,236,240,${(v * 0.42).toFixed(3)})`;
        ctx.fillRect((i % cols) * S + 1, Math.floor(i / cols) * S + 1, S - 1, S - 1);
      });
    };
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      if (ms - last < 33) return;
      last = ms;
      lit = lit.map((v) => v * 0.965);
      if (ms - spawn > 170 && lit.length) { spawn = ms; lit[Math.floor(Math.random() * lit.length)] = 0.5 + Math.random() * 0.5; }
      paint();
    };
    const size = new ResizeObserver(() => {
      cv.width = host.clientWidth;
      cv.height = host.clientHeight;
      cols = Math.ceil(cv.width / S);
      rows = Math.ceil(cv.height / S);
      lit = new Float32Array(cols * rows).map((_, i) => ((i * 7919) % 97 < 5 ? 0.7 : 0));
      paint();
    });
    size.observe(host);
    const seen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible && !still) raf = requestAnimationFrame(loop);
    });
    seen.observe(host);
    const move = (e: PointerEvent) => {
      const b = host.getBoundingClientRect();
      const i = Math.floor((e.clientY - b.top) / S) * cols + Math.floor((e.clientX - b.left) / S);
      if (i >= 0 && i < lit.length) lit[i] = 1;
    };
    if (!still) host.addEventListener("pointermove", move);
    return () => { cancelAnimationFrame(raf); size.disconnect(); seen.disconnect(); host.removeEventListener("pointermove", move); };
  }, []);
  return <canvas ref={ref} className="em-litgrid" aria-hidden />;
}

/** Barre d'appel : visible après le haut de page, cachée sur la démo, les services, les tarifs et le formulaire. */
export function StickyCta({ line, cta, href }: { line: string; cta: string; href: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const zones = ["accueil", "demo", "employes", "tarifs", "contact"].map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    const inside = new Set<Element>();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? inside.add(e.target) : inside.delete(e.target)));
      setOn(inside.size === 0 && window.scrollY > 400);
    });
    zones.forEach((z) => io.observe(z));
    return () => io.disconnect();
  }, []);
  return (
    <div className={`em-sticky${on ? " is-on" : ""}`} inert={!on}>
      <p>{line}</p>
      <a href={href} className="em-btn em-btn-hot em-btn-sm" target="_blank" rel="noopener">{cta}</a>
    </div>
  );
}
