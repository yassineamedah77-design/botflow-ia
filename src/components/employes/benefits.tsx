"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { Check, UserRound } from "lucide-react";
import type { Benefit, LandingCopy, Locale, Source } from "@/lib/employes-types";
import { OnView, Words } from "./fx";
import { Ticker } from "./magic";

const isOpen = (h: number) => h >= 9 && h < 19;
/** Arc de cadran : l'heure h occupe 15°, avec un léger espace entre deux heures. */
const arc = (h: number, r: number) => {
  const pt = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(160 + r * Math.cos(a)).toFixed(2)} ${(160 + r * Math.sin(a)).toFixed(2)}`;
  };
  return `M${pt(h * 15 + 1.4)}A${r} ${r} 0 0 1 ${pt(h * 15 + 13.6)}`;
};

function Hours({ c, locale }: { c: LandingCopy["benefits"]["hours"]; locale: Locale }) {
  const [h, setH] = useState(22);
  const label = locale === "fr" ? `${h}\u00a0h` : `${String(h).padStart(2, "0")}:00`;
  return (
    <div className="em-hours">
      <div className="em-dial">
        <svg viewBox="0 0 320 320" aria-hidden>
          {Array.from({ length: 24 }, (_, i) => (
            <g key={i} className={i === h ? "is-now" : ""} onPointerEnter={() => setH(i)} onClick={() => setH(i)}>
              <path d={arc(i, 146)} className="em-dial-sofia" />
              <path d={arc(i, 120)} className={isOpen(i) ? "em-dial-open" : "em-dial-shut"} />
            </g>
          ))}
        </svg>
        <div className="em-dial-face">
          <Image src="/sofia/sofia-visage.webp" alt="" width={64} height={64} />
          <strong>{label}</strong>
        </div>
      </div>
      <div>
        <label htmlFor="em-hour" className="em-sr">{c.pick}</label>
        <input id="em-hour" type="range" className="em-range" min={0} max={23} value={h} aria-valuetext={label} style={{ "--v": h / 23 } as CSSProperties} onChange={(e) => setH(Number(e.target.value))} />
        <p className="em-dial-line" aria-live="polite">{isOpen(h) ? c.open : c.closed}</p>
      </div>
    </div>
  );
}

/** Une carte : la preuve en image sur fond de lumière, le chiffre et ce qu'il change en dessous. */
function Card({ tone, b, source, sourceLabel, children }: { tone: string; b: Benefit; source?: Source; sourceLabel?: string; children: ReactNode }) {
  return (
    <article className="em-card">
      <div className="em-card-art" data-tone={tone}><div className="em-ui">{children}</div></div>
      <p className="em-stat"><Ticker text={b.stat} /></p>
      <h3>{b.title}</h3>
      <p>{b.body}</p>
      {source && <p className="em-source">{sourceLabel} <a href={source.href} target="_blank" rel="noopener">{source.label}</a></p>}
    </article>
  );
}

/** Sur grand écran, les cartes défilent de côté pendant que la page descend. Ailleurs, on les fait glisser. */
export function Benefits({ c, locale }: { c: LandingCopy["benefits"]; locale: Locale }) {
  const outer = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [dist, setDist] = useState(0);
  const { scrollYProgress } = useScroll({ target: outer, offset: ["start start", "end end"] });
  const x = useTransform(scrollYProgress, (p) => -p * dist);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1000px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)");
    const measure = () => setDist(mq.matches && rail.current && view.current ? Math.max(0, rail.current.scrollWidth - view.current.clientWidth) : 0);
    const ro = new ResizeObserver(measure);
    if (view.current) ro.observe(view.current);
    mq.addEventListener("change", measure);
    return () => { ro.disconnect(); mq.removeEventListener("change", measure); };
  }, []);

  return (
    <section
      ref={outer}
      id="benefices"
      className={`em-light em-rail-section${dist ? " is-pinned" : ""}`}
      style={dist ? { height: `calc(100svh + ${dist}px)` } : undefined}
      aria-labelledby="em-benefits"
    >
      <div className="em-rail-stick">
        <div className="em-wrap">
          <OnView id="em-benefits" className="em-h2 is-line"><Words text={c.title} /></OnView>
        </div>
        <div ref={view} className="em-rail-view">
          <motion.div ref={rail} className="em-rail-track" style={{ x }}>
            <Card tone="sun" b={c.speed}>
              <OnView as="div" className="em-bars">
                {c.speed.bars.map(([label, v]) => (
                  <p key={label} style={{ "--w": v / c.speed.bars[0][1] } as CSSProperties}><span>{label}</span><i /></p>
                ))}
                <p className="em-bars-sofia"><Image src="/sofia/sofia-visage.webp" alt="" width={36} height={36} />{c.speed.sofia}</p>
              </OnView>
            </Card>
            <Card tone="blue" b={c.hours}><Hours c={c.hours} locale={locale} /></Card>
            <Card tone="amber" b={c.focus}>
              <OnView as="div" className="em-sorted">
                {c.focus.items.map((q, i) => (
                  <p key={q} style={{ "--i": i } as CSSProperties}><span>{q}</span><em><Check size={15} strokeWidth={2.4} aria-hidden /> {c.focus.done}</em></p>
                ))}
                <p className="is-human" style={{ "--i": 3 } as CSSProperties}><span>{c.focus.human}</span><em><UserRound size={15} strokeWidth={2} aria-hidden /> {c.focus.humanTag}</em></p>
              </OnView>
            </Card>
            <Card tone="rose" b={c.reminders} source={c.reminders.source} sourceLabel={c.sourceLabel}>
              <OnView as="div" className="em-sheet">
                <p className="em-sheet-reply">{c.reminders.chat[0]}</p>
                <p className="em-sheet-ask">{c.reminders.chat[1]}</p>
                <p className="em-sheet-done"><Check size={16} strokeWidth={2.4} aria-hidden /> {c.reminders.done}</p>
              </OnView>
            </Card>
            <Card tone="steel" b={c.follow}>
              <OnView as="div" className="em-path">
                {c.follow.steps.map((s, i) => <span key={s} style={{ "--i": i } as CSSProperties}>{s}</span>)}
              </OnView>
            </Card>
            <Card tone="sun" b={c.cost}>
              <div className="em-sheet">
                <dl>{c.cost.rows.map(([k, v], i) => <div key={k} className={i === 1 ? "is-hit" : ""}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              </div>
            </Card>
            <Card tone="blue" b={c.languages}>
              <div className="em-lines">
                {c.languages.lines.map((l, i) => (
                  <div key={l.q} style={{ "--i": i } as CSSProperties}><p>{l.q}</p><p>{l.a}</p></div>
                ))}
              </div>
            </Card>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
