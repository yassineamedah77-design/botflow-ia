"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "framer-motion";
import { CalendarCheck, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { CrewId, CrewMember, LandingCopy } from "@/lib/employes-types";
import { Brand } from "./brands";

/** Sofia rend chaque service. shade : sa silhouette est projetée sur le mur derrière elle. */
const PORTRAIT: Record<CrewId, { src: string; w: number; h: number; flip?: boolean; shade?: boolean }> = {
  sofia: { src: "/sofia/sofia-debout.webp", w: 306, h: 924 },
  back: { src: "/sofia/sofia-portable.webp", w: 806, h: 1000, shade: true },
  reviews: { src: "/sofia/sofia-debout.webp", w: 306, h: 924, flip: true, shade: true },
  care: { src: "/sofia/sofia-bureau.webp", w: 936, h: 722, shade: true },
  reminders: { src: "/sofia/sofia-portable.webp", w: 806, h: 1000, shade: true },
  phone: { src: "/sofia/sofia-debout.webp", w: 306, h: 924, flip: true },
};

export function Portrait({ id, eager, alt = "" }: { id: CrewId; eager?: boolean; alt?: string }) {
  const p = PORTRAIT[id];
  return (
    <span className="em-studio" data-crew={id}>
      {p.shade && <Image src={p.src} alt="" width={p.w} height={p.h} sizes="300px" className={`em-shade${p.flip ? " is-flip" : ""}`} />}
      <Image src={p.src} alt={alt} width={p.w} height={p.h} sizes="300px" loading={eager ? "eager" : "lazy"} className={p.flip ? "is-flip" : undefined} />
    </span>
  );
}

/** Temps avant le message suivant : celui de lire le précédent, puis d'écrire. */
const beat = (text: string) => Math.min(2300, 750 + text.length * 15);
const playTime = (chat: CrewMember["chat"]) => chat.reduce((t, c) => t + beat(c.text), 0);
const REST = 5200; // temps laissé une fois la conversation finie

/** Les messages arrivent un par un, comme dans une vraie messagerie. À remonter (key) pour chaque conversation. */
function ArcChat({ chat, result, play, live }: Pick<CrewMember, "chat" | "result"> & { play: boolean; live: boolean }) {
  const reduced = useReducedMotion();
  const box = useRef<HTMLOListElement>(null);
  const [count, setCount] = useState(1);
  const shown = reduced ? chat.length + 1 : count; // les messages, puis le résultat

  useEffect(() => {
    if (!play || shown > chat.length) return;
    const id = window.setTimeout(() => setCount((c) => c + 1), beat(chat[shown - 1].text));
    return () => window.clearTimeout(id);
  }, [play, shown, chat]);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight; // petits écrans : le dernier message reste visible
  }, [shown]);

  return (
    <ol ref={box} className="em-arc-chat" aria-live={live ? "polite" : "off"}>
      {chat.slice(0, shown).map((c, i) => <li key={i} className={`is-${c.from}${chat[i - 1]?.from === c.from ? " is-next" : ""}`}>{c.text}</li>)}
      {play && shown < chat.length && chat[shown].from === "ai" && (
        <li key={`w${shown}`} className={`is-ai em-typing is-late${chat[shown - 1].from === "ai" ? " is-next" : ""}`} aria-hidden><span /><span /><span /></li>
      )}
      {shown > chat.length && (
        <li className="is-result">
          <CalendarCheck size={20} strokeWidth={1.8} aria-hidden />
          <span><strong>{result.title}</strong>{result.detail}</span>
        </li>
      )}
    </ol>
  );
}

/** Haut de page : les services tournent en arc, celui de devant montre une conversation. Le choix du métier la change sur place. */
export function CrewArc({ crew }: { crew: LandingCopy["crew"] }) {
  const n = crew.members.length;
  const total = n * 2; // deux tours de cartes, pour remplir l'arc des deux côtés
  const [active, setActive] = useState(0);
  const [sector, setSector] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hold, setHold] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const reduced = useReducedMotion();
  const sectors = crew.sectors.items;
  const m = crew.members[active % n];
  const front = active % n === 0; // premier service : le seul dont l'exemple suit le métier choisi
  const { chat = m.chat, result = m.result } = front ? sectors[sector] : m;
  const go = (step: number) => setActive((a) => (a + step + total) % total);
  const running = playing && !reduced;

  useEffect(() => {
    if (!running || hold || !inView) return;
    const id = window.setTimeout(() => {
      const next = (active + 1) % total;
      setActive(next);
      if (next % n === 0) setSector((s) => (s + 1) % sectors.length);
    }, playTime(chat) + REST);
    return () => window.clearTimeout(id);
  }, [active, running, hold, inView, total, n, sectors.length, chat]);

  const pick = (k: number) => {
    setSector(k);
    setPlaying(false);
    if (!front) setActive(active < n / 2 || active >= n * 1.5 ? 0 : n); // la carte d'accueil la plus proche
  };

  return (
    <div className="em-stage">
      <div className="em-sectors" role="group" aria-labelledby="em-sectors">
        <p id="em-sectors">{crew.sectors.label}</p>
        <div>
          {sectors.map((x, k) => <button key={x.id} type="button" aria-pressed={front && k === sector} onClick={() => pick(k)}>{x.label}</button>)}
        </div>
      </div>
      <div ref={ref} className="em-arc" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
        <div className="em-arc-cards" aria-hidden>
          {Array.from({ length: total }, (_, i) => {
            let d = (i - active + total) % total;
            if (d > total / 2) d -= total;
            const c = crew.members[i % n];
            return (
              <button key={i} type="button" tabIndex={-1} className="em-arc-card" data-slot={d} onClick={() => setActive(i)}>
                <Portrait id={c.id} eager={i === 0} />
                {c.state === "soon" && <span className="em-arc-state">{crew.states.soon}</span>}
                <span className="em-arc-label">
                  <span>{c.name}</span>
                  <span className="em-apps">{c.apps.map((a) => <Brand key={a} id={a} />)}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="em-arc-panel">
          <div className="em-arc-head">
            <Image src="/sofia/sofia-visage.webp" alt="" width={44} height={44} className="em-face" />
            <div>
              <p className="em-arc-name">Sofia</p>
              <p className="em-arc-role">{m.name}</p>
            </div>
            <span className="em-state" data-state={m.state}>{crew.states[m.state]}</span>
          </div>
          <ArcChat key={`${active}-${sector}`} chat={chat} result={result} play={inView} live={!playing} />
          <div className="em-arc-foot">
            <p>{crew.exampleLabel}</p>
            <div>
              <button type="button" className="em-round" onClick={() => go(-1)} aria-label={crew.prev}><ChevronLeft size={20} aria-hidden /></button>
              <button type="button" className="em-round em-pause" onClick={() => setPlaying((p) => !p)} aria-label={playing ? crew.pause : crew.play}>
                {playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
              </button>
              <button type="button" className="em-round" onClick={() => go(1)} aria-label={crew.next}><ChevronRight size={20} aria-hidden /></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
