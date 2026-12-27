"use client";

import { useState, type CSSProperties } from "react";
import type { LandingCopy, Locale } from "@/lib/employes-types";
import { OnView, Words } from "./fx";
import { euro as format } from "./money";

const PLAN = 290;

function Slider({ id, label, min, max, step, value, show, set }: { id: string; label: string; min: number; max: number; step: number; value: number; show: string; set: (v: number) => void }) {
  return (
    <div className="em-slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{show}</output>
      <input id={id} type="range" className="em-range" min={min} max={max} step={step} value={value} aria-valuetext={show} style={{ "--v": (value - min) / (max - min) } as CSSProperties} onChange={(e) => set(Number(e.target.value))} />
    </div>
  );
}

/** Le calcul ne repose que sur les réponses du visiteur : aucune statistique inventée. */
export function ValueCalc({ c, locale, href }: { c: LandingCopy["value"]; locale: Locale; href: string }) {
  const [week, setWeek] = useState(10);
  const [price, setPrice] = useState(200);
  const [rate, setRate] = useState(3);
  const euro = (v: number) => format(v, locale);
  const month = Math.round((week * 52) / 12);
  const booked = Math.round((month * rate) / 10);
  const even = Math.ceil(PLAN / price);

  return (
    <section className="em-dark em-section" aria-labelledby="em-value">
      <div className="em-wrap">
        <div className="em-head">
          <OnView id="em-value" className="em-h2"><Words text={c.title} /></OnView>
          <p className="em-body-lg">{c.body}</p>
        </div>
      <div className="em-value">
        <div>
          <Slider id="v-week" label={c.messages} min={1} max={60} step={1} value={week} show={String(week)} set={setWeek} />
          <Slider id="v-price" label={c.price} min={50} max={800} step={10} value={price} show={euro(price)} set={setPrice} />
          <Slider id="v-rate" label={c.rate} min={1} max={10} step={1} value={rate} show={String(rate)} set={setRate} />
        </div>
        <div className="em-value-out">
          <p className="em-value-big" aria-live="polite">{euro(booked * price)}</p>
          <p className="em-value-unit">{c.perMonth}</p>
          <div className="em-dots" aria-hidden>
            {Array.from({ length: month }, (_, i) => <i key={i} className={i < booked ? "is-on" : ""} style={{ transitionDelay: `${Math.min(i, 60) * 6}ms` }} />)}
          </div>
          <p className="em-value-legend">{c.legend.replace("{n}", String(month)).replace("{b}", String(booked))}</p>
          <p className="em-value-even">{(even === 1 ? c.breakEvenOne : c.breakEven).replace("{v}", euro(price)).replace("{k}", String(even))}</p>
          <a href={href} className="em-btn em-btn-hot" target="_blank" rel="noopener">{c.cta}</a>
          <p className="em-note">{c.note}</p>
        </div>
      </div>
      </div>
    </section>
  );
}
