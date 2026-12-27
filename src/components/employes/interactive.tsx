"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownRight, Menu, RotateCcw, Send, X } from "lucide-react";
import type { LandingCopy, Locale } from "@/lib/employes-types";
import { useDemo } from "./demo-context";

const LOCALES: { id: Locale; href: string; label: string }[] = [
  { id: "fr", href: "/", label: "FR" },
  { id: "pt", href: "/pt", label: "PT" },
  { id: "en", href: "/en", label: "EN" },
];

/** home : adresse de la landing, quand la barre sert sur une autre page. */
export function Nav({ nav, locale, calendly, home = "" }: { nav: LandingCopy["nav"]; locale: Locale; calendly: string; home?: string }) {
  const [open, setOpen] = useState(false);
  const [away, setAway] = useState(false);
  const [past, setPast] = useState(false);

  // La barre s'efface quand on descend et revient dès qu'on remonte.
  useEffect(() => {
    let y = window.scrollY;
    const onScroll = () => {
      const n = window.scrollY;
      setPast(n > 24);
      if (Math.abs(n - y) < 8) return;
      setAway(n > y && n > 300);
      y = n;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`em-nav${away && !open ? " is-away" : ""}${past ? " is-past" : ""}`}>
      <div className="em-wrap em-nav-row">
        <a href={home || "#top"} className="em-brand" rel="home">BotFlow IA</a>
        <nav aria-label="Navigation principale" className={`em-nav-links${open ? " is-open" : ""}`}>
          {nav.links.map((l) => (
            <a key={l.href} href={home + l.href} onClick={() => setOpen(false)}>{l.label}</a>
          ))}
        </nav>
        <div className="em-nav-end">
          <div className="em-lang" role="group" aria-label={nav.langLabel}>
            {LOCALES.map((l) => (
              <a key={l.id} href={l.href} hrefLang={l.id} aria-current={l.id === locale && !home ? "page" : undefined}>{l.label}</a>
            ))}
          </div>
          <a href={calendly} className="em-btn em-btn-hot em-btn-sm" target="_blank" rel="noopener">{nav.cta}</a>
          <button type="button" className="em-burger" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
            {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
        </div>
      </div>
    </header>
  );
}

export function DemoChat({ d, crmLabel }: { d: LandingCopy["demo"]; crmLabel: string }) {
  const { started, step, typing, messages, error, start, reset, choose, submit } = useDemo();
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputActive = step === "first" || step === "last" || step === "email";

  useEffect(() => {
    if (inputActive) inputRef.current?.focus({ preventScroll: true });
  }, [inputActive]);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, typing, step, error]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inputActive) return;
    if (submit(value)) setValue("");
  };

  return (
    <div className="em-phone">
      <div className="em-phone-head">
        <Image src="/sofia/sofia-visage.webp" alt="" width={40} height={40} className="em-avatar" />
        <div>
          <p className="em-phone-name">Sofia · {d.clinicName}</p>
          <p className="em-phone-status">{d.status}</p>
        </div>
        {started && (
          <button type="button" className="em-icon-btn" onClick={() => { reset(); setValue(""); }} aria-label={d.reset} title={d.reset}>
            <RotateCcw size={18} aria-hidden />
          </button>
        )}
      </div>

      {!started ? (
        <div className="em-launch">
          <Image src="/sofia/sofia-debout.webp" alt="Sofia" width={306} height={924} sizes="200px" />
          <button type="button" className="em-btn em-btn-hot em-btn-lg" onClick={() => start()}>{d.launch}</button>
          <p className="em-note">{d.privacyNote}</p>
        </div>
      ) : (
        <>
          <div className="em-log" ref={logRef} aria-live="polite" aria-relevant="additions">
            {messages.map((m) => (
              <div key={m.id} className={`em-msg em-msg-${m.from}`}>
                <p>{m.text}</p>
                <span className="em-msg-time">{m.at}</span>
              </div>
            ))}
            {typing && (
              <div className="em-msg em-msg-sofia em-typing" aria-label="Sofia écrit">
                <span /><span /><span />
              </div>
            )}
            {error && (
              <div id="em-demo-error" className="em-msg em-msg-sofia em-msg-error" role="alert">
                <p>{error}</p>
              </div>
            )}
            {step === "question" && (
              <div className="em-chips">
                {d.questions.map((q) => (
                  <button key={q.id} type="button" onClick={() => choose("question", q.id)}>{q.label}</button>
                ))}
              </div>
            )}
            {step === "slot" && (
              <div className="em-chips">
                {d.slots.map((s) => (
                  <button key={s.id} type="button" onClick={() => choose("slot", s.id)}>{s.label}</button>
                ))}
              </div>
            )}
            {step === "done" && (
              <a href="#crm" className="em-see-crm">{crmLabel} <ArrowDownRight size={16} aria-hidden /></a>
            )}
          </div>
          <form className="em-input" onSubmit={onSubmit} noValidate>
            <label className="em-sr" htmlFor="em-demo-input">{d.inputPlaceholder}</label>
            <input
              id="em-demo-input"
              ref={inputRef}
              type="text"
              inputMode={step === "email" ? "email" : "text"}
              autoComplete="off"
              placeholder={d.inputPlaceholder}
              value={value}
              disabled={!inputActive}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "em-demo-error" : undefined}
              onChange={(e) => setValue(e.target.value)}
            />
            <button type="submit" className="em-icon-btn em-send" disabled={!inputActive} aria-label={d.send}>
              <Send size={18} aria-hidden />
            </button>
          </form>
          <p className="em-note em-note-in">{d.privacyNote}</p>
        </>
      )}
    </div>
  );
}
