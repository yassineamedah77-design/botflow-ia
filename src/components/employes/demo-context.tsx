"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { LandingCopy } from "@/lib/employes-types";

export type Msg = { id: number; from: "sofia" | "user"; text: string; at: string };
export type Step = "idle" | "question" | "slot" | "first" | "last" | "email" | "done";
export type Lead = { firstName: string; lastName: string; email: string; service: string; price: number; slot: string };

type Ctx = {
  started: boolean;
  step: Step;
  typing: boolean;
  messages: Msg[];
  lead: Lead;
  error: string;
  start: () => void;
  reset: () => void;
  choose: (kind: "question" | "slot", id: string) => void;
  submit: (value: string) => boolean;
};

const DemoCtx = createContext<Ctx | null>(null);
const EMPTY: Lead = { firstName: "", lastName: "", email: "", service: "", price: 0, slot: "" };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");

export function DemoProvider({ demo, lowerSlot = false, children }: { demo: LandingCopy["demo"]; lowerSlot?: boolean; children: ReactNode }) {
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [typing, setTyping] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [lead, setLead] = useState<Lead>(EMPTY);
  const [error, setError] = useState("");
  const token = useRef(0);
  const nextId = useRef(0);
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const push = useCallback((from: Msg["from"], text: string) => {
    nextId.current += 1;
    const m = { id: nextId.current, from, text, at: clock() };
    setMessages((prev) => [...prev, m]);
  }, []);

  /** Sofia répond : indicateur de saisie, puis messages en séquence. */
  const say = useCallback(
    async (texts: string[], then: Step) => {
      const my = token.current;
      for (const text of texts) {
        if (!reduced.current) {
          setTyping(true);
          await new Promise((r) => setTimeout(r, Math.min(1500, 500 + text.length * 13)));
          if (my !== token.current) return;
          setTyping(false);
        }
        push("sofia", text);
      }
      setStep(then);
    },
    [push],
  );

  const reset = useCallback(() => {
    token.current += 1;
    setStarted(false);
    setStep("idle");
    setTyping(false);
    setMessages([]);
    setLead(EMPTY);
    setError("");
  }, []);

  const ask = useCallback(
    (id: string) => {
      const q = demo.questions.find((x) => x.id === id);
      if (!q) return;
      push("user", q.label);
      setLead((l) => ({ ...l, service: q.service, price: q.price }));
      setStep("idle");
      void say([q.answer, demo.askSlot], "slot");
    },
    [demo, push, say],
  );

  const start = useCallback(() => {
    if (started) return;
    setStarted(true);
    void say(demo.greeting, "question");
  }, [started, say, demo.greeting]);

  const choose = useCallback(
    (kind: "question" | "slot", id: string) => {
      if (kind === "question" && step === "question") {
        ask(id);
      } else if (kind === "slot" && step === "slot") {
        const s = demo.slots.find((x) => x.id === id);
        if (!s) return;
        push("user", s.label);
        setLead((l) => ({ ...l, slot: s.label }));
        setStep("idle");
        void say([demo.askFirstName], "first");
      }
    },
    [step, demo, push, say, ask],
  );

  const submit = useCallback(
    (raw: string) => {
      const value = raw.trim();
      if (!value) {
        setError(demo.emptyField);
        return false;
      }
      if (step === "first") {
        setError("");
        push("user", value);
        setLead((l) => ({ ...l, firstName: value }));
        setStep("idle");
        void say([fill(demo.askLastName, { prenom: value })], "last");
        return true;
      }
      if (step === "last") {
        setError("");
        push("user", value);
        setLead((l) => ({ ...l, lastName: value }));
        setStep("idle");
        void say([fill(demo.askEmail, { prenom: lead.firstName })], "email");
        return true;
      }
      if (step === "email") {
        if (!EMAIL_RE.test(value)) {
          setError(demo.invalidEmail);
          return false;
        }
        setError("");
        push("user", value);
        setLead((l) => ({ ...l, email: value }));
        setStep("idle");
        const v = { prenom: lead.firstName, creneau: lowerSlot ? lead.slot.charAt(0).toLocaleLowerCase() + lead.slot.slice(1) : lead.slot };
        void say([...demo.handoff.map((t) => fill(t, v)), demo.done], "done");
        return true;
      }
      return false;
    },
    [step, demo, push, say, lead.firstName, lead.slot, lowerSlot],
  );

  // Démarrage depuis la section des services (événement) ou ?demo=1
  useEffect(() => {
    window.addEventListener("em:start-demo", start);
    const auto = new URLSearchParams(window.location.search).get("demo") === "1" ? window.setTimeout(start, 0) : undefined;
    return () => {
      window.clearTimeout(auto);
      window.removeEventListener("em:start-demo", start);
    };
  }, [start]);

  const value = useMemo(
    () => ({ started, step, typing, messages, lead, error, start, reset, choose, submit }),
    [started, step, typing, messages, lead, error, start, reset, choose, submit],
  );
  return <DemoCtx.Provider value={value}>{children}</DemoCtx.Provider>;
}

export function useDemo() {
  const c = useContext(DemoCtx);
  if (!c) throw new Error("useDemo hors DemoProvider");
  return c;
}
