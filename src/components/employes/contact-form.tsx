"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import type { LandingCopy } from "@/lib/employes-types";

const INBOX = "contact.botflow@gmail.com";

/**
 * Envoi par email, directement depuis le navigateur : FormSubmit refuse les appels d'un serveur (403).
 * Tant que la boîte n'est pas activée, il répond 200 avec success "false".
 */
async function sendByEmail(data: Record<string, string>) {
  const res = await fetch(`https://formsubmit.co/ajax/${INBOX}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      _subject: `Nouveau lead BotFlow IA : ${data.topic || data.name}`,
      _template: "table",
      name: data.name,
      email: data.email,
      topic: data.topic,
      message: data.message,
      page: window.location.pathname,
    }),
    signal: AbortSignal.timeout(12000),
  });
  const reply = (await res.json()) as { success?: string | boolean };
  if (!res.ok || String(reply.success) !== "true") throw new Error(`formsubmit ${res.status}`);
}

/** Lien vers le formulaire, avec le sujet déjà choisi. */
export function TopicLink({ topic, className, children }: { topic: string; className?: string; children: ReactNode }) {
  const choose = () => {
    const select = document.querySelector<HTMLSelectElement>("#c-topic");
    if (select) select.value = topic;
  };
  return <a href="#contact" className={className} onClick={choose}>{children}</a>;
}

export function ContactForm({ f, privacyLabel }: { f: LandingCopy["final"]["form"]; privacyLabel: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "ok" | "error">("idle");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
    if (data.company_website) return setStatus("ok"); // champ piège rempli par un robot : rien n'est envoyé
    setStatus("sending");
    try {
      await sendByEmail(data);
      setStatus("ok");
    } catch {
      setStatus("error");
    }
  }

  if (status === "ok") return <p role="status" className="em-form-ok">{f.success}</p>;

  return (
    <form className="em-form" onSubmit={onSubmit}>
      <input type="text" name="company_website" tabIndex={-1} autoComplete="off" aria-hidden="true" hidden />
      <div>
        <label htmlFor="c-name">{f.name}</label>
        <input id="c-name" name="name" required autoComplete="name" maxLength={200} />
      </div>
      <div>
        <label htmlFor="c-email">{f.email}</label>
        <input id="c-email" name="email" type="email" required autoComplete="email" maxLength={200} />
      </div>
      <div className="em-form-wide">
        <label htmlFor="c-topic">{f.topic}</label>
        <select id="c-topic" name="topic" required defaultValue="">
          <option value="" disabled>{f.topicEmpty}</option>
          {f.topics.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      <div className="em-form-wide">
        <label htmlFor="c-msg">{f.message}</label>
        <textarea id="c-msg" name="message" required rows={4} maxLength={3000} placeholder={f.messagePh} />
      </div>
      {status === "error" && (
        <p role="alert" className="em-form-wide em-form-error">{f.error} <a href={`mailto:${INBOX}`}>{INBOX}</a>.</p>
      )}
      <div className="em-form-wide em-form-end">
        <button type="submit" className="em-btn em-btn-hot" disabled={status === "sending"}>
          {status === "sending" ? f.sending : f.submit}
        </button>
        <p>{f.privacy} <a href="/politique-confidentialite">{privacyLabel}</a></p>
      </div>
    </form>
  );
}
