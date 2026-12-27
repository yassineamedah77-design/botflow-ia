"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { LandingCopy, Locale, LogRow } from "@/lib/employes-types";
import { useDemo } from "./demo-context";
import { euro } from "./money";

/**
 * Copie du tableau de bord réel (sofia-app, page /portail). Les montants sont ceux de son mode démo,
 * avec les mêmes calculs : total = rendez-vous + no-shows évités, 3 minutes gagnées par message.
 * Deux écarts voulus : Sofia réserve sans confirmation de l'équipe, et l'abonnement est à 290 €.
 */
const MONTH = { bookings: 16, revenue: 590, back: 3, backRevenue: 65, reminders: 18, saved: 113, messages: 212, late: 106 };
const PRICE = 290;
const AUDIT_LOSS = 461;
const PAST = [0, 0, 0, 0, 451];
const MINUTES_PER_MESSAGE = 3;
const FIRST_ROWS = 4;

const LANG: Record<Locale, string> = { fr: "fr-FR", pt: "pt-PT", en: "en-GB" };
const fill = (t: string, v: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

const never = () => () => {};
const thisMonth = () => new Date().getFullYear() * 12 + new Date().getMonth();

/** Le montant défile quand un rendez-vous s'ajoute. */
function useCount(target: number) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      const k = still ? 1 : Math.min(1, (now - t0) / 1100);
      from.current = Math.round(start + (target - start) * (1 - Math.pow(1 - k, 3)));
      setShown(from.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

function Log({ rows, c, locale }: { rows: (LogRow & { fresh?: boolean })[]; c: LandingCopy["crm"]; locale: Locale }) {
  return (
    <table className="em-dash-log">
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.kind}-${r.text}`} className={r.fresh ? "is-new" : undefined}>
            <td>{r.when}</td>
            <td>{c.kinds[r.kind]}</td>
            <td>{r.text}</td>
            <td><span className="em-tag" data-state={r.state}>{c.states[r.state]}</span></td>
            <td>{r.price ? euro(r.price, locale) : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Dashboard({ c, business, locale }: { c: LandingCopy["crm"]; business: string; locale: Locale }) {
  const { lead, step, messages } = useDemo();
  const [handled, setHandled] = useState(false);
  // Le mois n'est connu que dans le navigateur : la page, elle, est fabriquée à l'avance
  const month = useSyncExternalStore(never, thisMonth, () => null);

  const booked = step === "done" && lead.price > 0;
  const who = `${lead.firstName} ${lead.lastName.charAt(0).toLocaleUpperCase(LANG[locale])}.`;
  const revenue = MONTH.revenue + (booked ? lead.price : 0);
  const total = revenue + MONTH.saved;
  const shown = useCount(total);
  const count = MONTH.messages + messages.filter((m) => m.from === "user").length;
  const number = (v: number) => new Intl.NumberFormat(LANG[locale], { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(v);

  const next = [
    ...(booked ? [{ title: `${lead.service}, ${locale === "en" ? lead.slot : lead.slot.charAt(0).toLocaleLowerCase() + lead.slot.slice(1)}`, detail: `${who} · ${c.viaDemo} · ${c.now.toLocaleLowerCase()}`, fresh: true }] : []),
    ...c.upcoming.map((u) => ({ ...u, fresh: false })),
  ];
  const log: (LogRow & { fresh?: boolean })[] = [
    ...(booked ? [{ when: c.now, kind: "booking" as const, text: `${lead.service} · ${who}`, state: "ok" as const, price: lead.price, fresh: true }] : []),
    ...c.log.map((r) => (handled && r.state === "todo" ? { ...r, state: "done" as const } : r)),
  ];
  const bars = [...PAST, total];
  const top = Math.max(...bars);

  return (
    <div className="em-dash" role="group" aria-label={c.title}>
      <div className="em-dash-head">
        <p><strong>Sofia</strong> <span>{business}</span></p>
        <span className="em-tag" data-state="live">{c.example}</span>
      </div>

      <div className="em-dash-card em-dash-total">
        <div>
          <p>{c.total}</p>
          <p className="em-dash-big">{euro(shown, locale)}</p>
        </div>
        <div>
          <p>{fill(c.roi, { roi: number(total / PRICE), price: euro(PRICE, locale) })}</p>
          <p>{fill(c.before, { lost: euro(AUDIT_LOSS, locale) })}</p>
        </div>
      </div>

      <div className="em-dash-stats">
        <div className="em-dash-card">
          <p>{c.bookings}</p>
          <strong>{MONTH.bookings + (booked ? 1 : 0)}</strong>
          <p><b>{euro(revenue, locale)}</b></p>
          <p>{fill(c.back, { n: MONTH.back, v: euro(MONTH.backRevenue, locale) })}</p>
        </div>
        <div className="em-dash-card">
          <p>{c.saved}</p>
          <strong>{MONTH.reminders}</strong>
          <p><b>{euro(MONTH.saved, locale)}</b> <span className="em-tag">{c.estimate}</span></p>
        </div>
        <div className="em-dash-card">
          <p>{c.messages}</p>
          <strong>{count}</strong>
          <p>{fill(c.late, { n: MONTH.late })}</p>
          <p>{fill(c.hours, { h: number((count * MINUTES_PER_MESSAGE) / 60) })}</p>
        </div>
        <div className="em-dash-card">
          <p>{c.history}</p>
          <div className="em-dash-bars" aria-hidden>
            {bars.map((v, i) => (
              <span key={i} data-m={month === null ? "" : String(((month - (bars.length - 1 - i)) % 12) + 1).padStart(2, "0")}>
                <i style={{ "--v": v / top } as CSSProperties} />
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="em-dash-two">
        <div className="em-dash-card">
          <h4>{c.next} <span className="em-tag" data-state="ok">{next.length}</span></h4>
          <ul className="em-dash-list">
            {next.map((n) => (
              <li key={n.title} className={n.fresh ? "is-new" : undefined}>
                <span>{n.title}<small>{n.detail}</small></span>
                <span className="em-tag" data-state="ok">{c.states.ok}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="em-dash-card">
          <h4>{c.team} {!handled && <span className="em-tag" data-state="todo">1</span>}</h4>
          <div aria-live="polite">
            {handled ? <p className="em-muted">{c.allDone}</p> : (
              <>
                <ul className="em-dash-list"><li><span>{c.question.title}<small>{c.question.detail}</small></span></li></ul>
                <button type="button" className="em-dash-done" onClick={() => setHandled(true)}>{c.markDone}</button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="em-dash-card is-log">
        <h4>{c.activity}</h4>
        <Log rows={log.slice(0, FIRST_ROWS)} c={c} locale={locale} />
        <details>
          <summary>{fill(c.rest, { n: log.length - FIRST_ROWS })}</summary>
          <Log rows={log.slice(FIRST_ROWS)} c={c} locale={locale} />
        </details>
      </div>

      <p className="em-note" style={{ margin: "0 6px 4px" }}>{c.note}</p>
      <p className="em-sr" aria-live="polite">{booked ? c.added : ""}</p>
    </div>
  );
}
