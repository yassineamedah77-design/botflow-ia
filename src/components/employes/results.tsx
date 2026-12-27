"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useInView, useReducedMotion } from "framer-motion";
import { Check, ClipboardCheck, ListChecks, MessageCircleReply, MoonStar, TrendingUp } from "lucide-react";
import type { LandingCopy, Locale } from "@/lib/employes-types";
import { OnView, Words } from "./fx";
import { BorderBeam, Ticker } from "./magic";
import { euro } from "./money";

type Card = LandingCopy["results"]["cards"][number];

const ICON: Record<Card["id"], typeof Check> = { revenue: TrendingUp, lost: MessageCircleReply, evening: MoonStar, record: ClipboardCheck, monday: ListChecks };
const DWELL = 5200;

function Scene({ card, sample, locale }: { card: Card; sample: string; locale: Locale }) {
  if (card.id === "evening") {
    return (
      <div className="em-scene is-evening">
        <Image src="/sofia/sofia-portable.webp" alt="" width={806} height={1000} sizes="260px" />
        <ul>{card.rows.map(([k, v], i) => <li key={k} style={{ "--i": i } as CSSProperties} data-live={i === 1}><strong>{k}</strong>{v}</li>)}</ul>
      </div>
    );
  }
  if (card.id === "lost") {
    return (
      <div className="em-scene is-chat">
        {card.rows.map(([at, t], i) => <p key={t} style={{ "--i": i } as CSSProperties}><span>{t}</span><small>{at}</small></p>)}
        <em>{sample}</em>
      </div>
    );
  }
  return (
    <div className={`em-scene is-${card.id}`}>
      <ul>
        {card.rows.map(([k, v], i) => (
          <li key={k} style={{ "--i": i } as CSSProperties}>
            {card.id === "monday" && <Check size={16} strokeWidth={2.4} aria-hidden />}
            <span>{k}</span><strong>{v}</strong>
          </li>
        ))}
      </ul>
      {card.foot && <p className="em-scene-foot"><span>{card.foot[0]}</span><Ticker text={euro(card.foot[1], locale)} /></p>}
      <em>{sample}</em>
    </div>
  );
}

/** Un bénéfice par carte. Elles s'ouvrent à tour de rôle ; un clic en choisit une et arrête le défilement. */
export function Results({ c, locale }: { c: LandingCopy["results"]; locale: Locale }) {
  const [on, setOn] = useState(0);
  const [auto, setAuto] = useState(true);
  const [hold, setHold] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduced = useReducedMotion();
  const running = auto && !hold && inView && !reduced;
  const n = c.cards.length;

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => setOn((k) => (k + 1) % n), DWELL);
    return () => window.clearTimeout(id);
  }, [running, on, n]);

  return (
    <section className="em-light em-section em-tight" aria-labelledby="em-results">
      <div className="em-wrap">
        <OnView id="em-results" className="em-h2 is-line"><Words text={c.title} /></OnView>
        <div ref={ref} className="em-folds" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
          {c.cards.map((card, k) => {
            const open = k === on;
            const Icon = ICON[card.id];
            return (
              <article key={card.id} className="em-fold" data-on={open}>
                {open && <BorderBeam />}
                <h3>
                  <button type="button" aria-expanded={open} aria-controls={`em-fold-${card.id}`} onClick={() => { setAuto(false); setOn(k); }}>{card.title}</button>
                </h3>
                <p className="em-fold-text">{card.body}</p>
                <Icon className="em-fold-icon" size={26} strokeWidth={1.5} aria-hidden />
                <div id={`em-fold-${card.id}`} className="em-fold-in" inert={!open}>
                  <Scene key={open ? "on" : "off"} card={card} sample={c.sample} locale={locale} />
                </div>
                {open && running && <i className="em-fold-bar" style={{ animationDuration: `${DWELL}ms` }} aria-hidden />}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
