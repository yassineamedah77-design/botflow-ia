"use client";

import { useState, useSyncExternalStore, type CSSProperties } from "react";
import Image from "next/image";
import { ArrowDownRight, Check, ChevronDown } from "lucide-react";
import type { CrewId, LandingCopy } from "@/lib/employes-types";
import { Brand } from "./brands";
import { Portrait } from "./crew";
import { OnView } from "./fx";

const WIDE = "(min-width: 1000px)";
const watchWide = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** La plateforme du gérant : un interrupteur par service, un seul prix. Le détail du service choisi s'ouvre à côté, ou sous la ligne sur mobile. */
export function Services({ crew, c, demoLabel }: { crew: LandingCopy["crew"]; c: LandingCopy["team"]; demoLabel: string }) {
  const ready = crew.members.filter((m) => m.state === "ready");
  const wide = useSyncExternalStore(watchWide, () => window.matchMedia(WIDE).matches, () => false);
  const [picked, setPicked] = useState<CrewId | null>(null); // rien d'ouvert sur mobile : la liste des interrupteurs se voit d'un coup
  const open = picked ?? (wide ? crew.members[0].id : null);
  const [cut, setCut] = useState<CrewId[]>([]); // services coupés ; tous actifs au départ
  const [touched, setTouched] = useState(false);

  const flip = (id: CrewId) => {
    setTouched(true);
    if (wide) setPicked(id);
    setCut((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  };

  return (
    <OnView as="div" className="em-svc" amount={0.35}>
      <div className="em-svc-card" data-touched={touched}>
        <div className="em-svc-head">
          <Image src="/sofia/sofia-visage.webp" alt="" width={44} height={44} className="em-face" />
          <div>
            <p>{c.platform}</p>
            <p role="status">{c.count.replace("{n}", String(ready.length - cut.length)).replace("{total}", String(ready.length))}</p>
          </div>
          <span className="em-state">{c.preview}</span>
        </div>
        <ul className="em-svc-list">
          {crew.members.map((m, i) => {
            const soon = m.state === "soon";
            const on = !soon && !cut.includes(m.id);
            const shown = open === m.id;
            return (
              <li key={m.id} data-on={on} data-open={shown}>
                <div className="em-svc-row">
                  <button type="button" className="em-svc-pick" aria-expanded={shown} aria-controls={`em-svc-${m.id}`} onClick={() => setPicked(shown && !wide ? null : m.id)}>
                    <span>{m.name}<small>{soon ? crew.states.soon : on ? c.on : c.off}</small></span>
                    <span className="em-apps">{m.apps.map((a) => <Brand key={a} id={a} />)}</span>
                    <ChevronDown className="em-svc-chev" size={18} aria-hidden />
                  </button>
                  <button type="button" role="switch" className="em-switch" aria-checked={on} aria-label={m.name} disabled={soon} style={{ "--i": i } as CSSProperties} onClick={() => flip(m.id)}><i /></button>
                </div>
                <div id={`em-svc-${m.id}`} className="em-svc-detail" hidden={!shown}>
                  <Portrait id={m.id} alt={crew.portraitAlt.replace("{service}", m.name)} />
                  <div className="em-svc-text">
                    <h3>{m.name}</h3>
                    <p className="em-svc-gain">{soon || on ? m.gain : c.offTitle}</p>
                    {soon || on ? (
                      <>
                        {on && <h4>{c.tasks}</h4>}
                        <ul>{m.tasks.map((t) => <li key={t}><Check size={18} strokeWidth={2.2} aria-hidden />{t}</li>)}</ul>
                      </>
                    ) : <p className="em-svc-off">{c.offBody}</p>}
                    {m.id === "sofia" && on && <a href="#demo" className="em-btn em-btn-ink" onClick={() => window.dispatchEvent(new Event("em:start-demo"))}>{demoLabel} <ArrowDownRight size={18} aria-hidden /></a>}
                    {soon && <><p className="em-svc-off">{c.soonNote}</p><a href="#contact" className="em-btn em-btn-ink">{c.soonCta}</a></>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="em-svc-price">
          <p>{c.priceLabel}<strong>{c.price}</strong></p>
          <p key={cut.length}>{c.priceNote}</p>
        </div>
      </div>
    </OnView>
  );
}
