"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useScroll, useSpring, useVelocity } from "framer-motion";
import { Pause, Play } from "lucide-react";
import type { LandingCopy, LimitId } from "@/lib/employes-types";
import { OnView } from "./fx";

const DOT = { fill: "currentColor" };

/** Ce qui est interdit, dessiné sur 96 × 96. Le trait vient de .em-ban, le fond clair de la classe « f ». */
const OBJECT: Record<LimitId, ReactNode> = {
  medical: ( // stéthoscope
    <>
      <path d="M34 26h-5v17a13 13 0 0 0 26 0V26h-5M42 56v5a12 12 0 0 0 24 0v-7" />
      <circle className="f" cx="66" cy="47" r="7" />
      <circle cx="66" cy="47" r="1.6" {...DOT} />
    </>
  ),
  legal: ( // balance de la justice
    <>
      <path d="M48 24v46M36 71h24M28 33c8 0 14-2 20-6 6 4 12 6 20 6" />
      <path className="f" d="M28 34 19 54a9.5 7 0 0 0 18 0zM68 34l-9 20a9.5 7 0 0 0 18 0z" />
      <circle cx="48" cy="25" r="3" {...DOT} />
    </>
  ),
  price: ( // étiquette au prix inconnu
    <>
      <path className="f" d="M71 29a4 4 0 0 0-4-4H48a5 5 0 0 0-3.5 1.5l-20 20a5 5 0 0 0 0 7l18 18a5 5 0 0 0 7 0l20-20A5 5 0 0 0 71 48z" />
      <circle cx="61" cy="35" r="3.6" />
      <path d="M39.5 46.5a5.5 5.5 0 1 1 7.5 5.100c-1.5.7-2 1.5-2 3.400" />
      <circle cx="45" cy="60.5" r=".9" {...DOT} />
    </>
  ),
  human: ( // masque souriant
    <>
      <path className="f" d="M27 28c14 5 28 5 42 0 2 20-4 37-21 43-17-6-23-23-21-43z" />
      <path d="M35 41c2.5-3 6.5-3 9 0M52 41c2.5-3 6.5-3 9 0M38 53c5 6 15 6 20 0M27 34c-4 0-7 2-8 5M69 34c4 0 7 2 8 5" />
    </>
  ),
  rules: ( // consignes déchirées
    <>
      <path className="f" d="M30 24h36v21l-7 5-6-6-6 7-6-6-5 5-6-4zM30 53l6 4 5-5 6 6 6-7 6 6 7-5v21H30z" />
      <path d="m37 33 2.5 2.5 4-4.5M49 34h10M37 65l2.5 2.5 4-4.5M49 66h10" />
    </>
  ),
};

/** Panneau d'interdiction : la barre se trace, et laisse voir le dessin en dessous. */
function Ban({ id }: { id: LimitId }) {
  return (
    <svg className="em-ban" viewBox="0 0 96 96" fill="none" aria-hidden>
      <g transform="translate(48 48) scale(1.16) translate(-48 -48)">{OBJECT[id]}</g>
      <g className="em-ban-sign">
        <circle cx="48" cy="48" r="43" />
        <path d="M17.5 17.5 78.5 78.5" pathLength={1} />
      </g>
    </svg>
  );
}

/** Les interdictions de Sofia en bande défilante. Elle s'arrête sous la souris ou avec le bouton, et accélère un peu quand la page défile. */
export function Limits({ c, pause, play }: { c: LandingCopy["team"]; pause: string; play: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const { scrollY } = useScroll();
  const speed = useSpring(useVelocity(scrollY), { stiffness: 140, damping: 40 });

  useEffect(() => {
    let rate = 1;
    return speed.on("change", (v) => {
      const next = 1 + Math.min(6, Math.round(Math.abs(v) / 250)) / 2; // par paliers : on ne relance pas l'animation à chaque image
      if (next === rate) return;
      rate = next;
      track.current?.getAnimations()[0]?.updatePlaybackRate(rate);
    });
  }, [speed]);

  return (
    <OnView as="div" className="em-bans" amount={0.5}>
      <div className="em-bans-head">
        <h3>{c.limitsTitle}</h3>
        <button type="button" className="em-round em-bans-pause" onClick={() => setPaused((p) => !p)} aria-label={paused ? play : pause}>
          {paused ? <Play size={17} aria-hidden /> : <Pause size={17} aria-hidden />}
        </button>
      </div>
      <div className="em-bans-view">
        <div ref={track} className="em-bans-track" data-paused={paused}>
          {[0, 1, 2, 3].map((copy) => (
            <ul key={copy} aria-hidden={copy > 0 || undefined}>
              {c.limits.map(([id, text], i) => <li key={id} style={{ "--i": i } as CSSProperties}><Ban id={id} />{text}</li>)}
            </ul>
          ))}
        </div>
      </div>
    </OnView>
  );
}
