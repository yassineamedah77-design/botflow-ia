"use client";

/**
 * Effets repris de Magic UI (magicui.design, licence MIT) et adaptés à la landing :
 * Number Ticker et Border Beam. Sans JavaScript ou en mouvement réduit, le contenu final est affiché tel quel.
 */
import { useEffect, useRef } from "react";
import { animate, useInView, useReducedMotion } from "framer-motion";

/** Fait défiler le premier nombre du texte jusqu'à sa valeur : « 9,53 € par jour », « 118 h ». */
export function Ticker({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.8 });
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    const raw = text.match(/\d+(?:[.,]\d+)?/)?.[0];
    if (!el || !raw || reduced) return;
    const digits = raw.split(/[.,]/)[1]?.length ?? 0;
    const write = (v: number) => {
      const n = v.toFixed(digits);
      el.textContent = text.replace(raw, raw.includes(",") ? n.replace(".", ",") : n);
    };
    const goal = Number(raw.replace(",", "."));
    if (!seen) {
      write(0);
      return () => write(goal);
    }
    const run = animate(0, goal, { duration: 1.5, ease: [0.16, 1, 0.3, 1], onUpdate: write });
    return () => { run.stop(); write(goal); };
  }, [text, seen, reduced]);

  return <span ref={ref} className={className}>{text}</span>;
}

/** Trait de lumière qui fait le tour d'une carte. Le parent doit être positionné. */
export function BorderBeam() {
  return <span className="em-beam" aria-hidden><i /></span>;
}
