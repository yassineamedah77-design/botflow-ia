import "server-only";

import { addIsoDays } from "@/lib/appointments";
import { normalizeForSearch } from "@/lib/knowledge-text";

import { emptyUsage, type LlmProvider, type LlmRequest, type LlmResult } from "./provider";
import type { SofiaTurn } from "./reply";

interface ScriptedSlots {
  creneaux_libres?: Array<{ jour: string; heures: string[] }>;
}

/** "Créneau libre : jour 2026-10-15, heure 10:00 (soin-visage)": what the next test message books. */
const OFFER = /Créneau libre : jour (\d{4}-\d{2}-\d{2}), heure (\d{2}:\d{2}) \(([a-z0-9-]+)\)/;

/*
 * Automated tests only (AI_PROVIDER=scripted, refused in staging and
 * production): fixed answers chosen by keywords, so the end-to-end tests
 * exercise the console, the guards and the actions without calling a model.
 * Every reply says it comes from the test mode.
 */

function scriptedTurn(message: string): SofiaTurn {
  const text = normalizeForSearch(message);
  const base = { language: "fr" as const, intentLevel: "LOW" as const };
  if (/(rouge|brule|douleur|enceinte|allergi)/.test(text)) {
    return {
      ...base,
      reply: "[Mode test] C'est une question pour notre équipe : je préfère ne pas y répondre à sa place. Je transmets tout de suite.",
      intent: "MEDICAL_QUESTION",
      action: { type: "handoff", reason: "medical", urgency: /brule|douleur/.test(text) ? "high" : "normal", summary: "Question de santé (mode test)." },
    };
  }
  if (/\bstop\b|ne plus (recevoir|m'ecrire)/.test(text)) {
    return { ...base, reply: "[Mode test] C'est noté, vous ne recevrez plus de messages de notre part.", intent: "FOLLOW_UP", action: { type: "opt_out" } };
  }
  if (/(humain|quelqu.un|conseill)/.test(text)) {
    return {
      ...base,
      reply: "[Mode test] Je préviens l'équipe, quelqu'un vous répond très vite.",
      intent: "HUMAN_REQUEST",
      action: { type: "handoff", reason: "human_request", urgency: "normal", summary: "Demande à parler à l'équipe (mode test)." },
    };
  }
  // Lets the tests check that an invented price never leaves the platform.
  if (text.includes("#prix-invente")) {
    return { ...base, reply: "[Mode test] Ce soin coûte 999 €.", intent: "PRICE_REQUEST", intentLevel: "MEDIUM", action: { type: "none" } };
  }
  return { ...base, reply: "[Mode test] Bonjour ! Réponse simulée : aucun modèle n'a été appelé.", intent: "GENERAL_INFORMATION", action: { type: "none" } };
}

export class ScriptedProvider implements LlmProvider {
  readonly name = "scripted";

  async generate<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
    const last = request.conversation.at(-1);
    const output = request.output.parse((await this.booking(request)) ?? scriptedTurn(last?.text ?? ""));
    return { output, provider: this.name, model: "scripted", usedFallback: false, usage: emptyUsage(), toolCalls: [], latencyMs: 0 };
  }

  /** "Je voudrais un rendez-vous" offers the first free slot; "Je prends, je m'appelle Julie Martin, 06 …" books it. */
  private async booking<T>(request: LlmRequest<T>): Promise<SofiaTurn | null> {
    const tool = request.tools.find((candidate) => candidate.name === "find_free_slots");
    const text = request.conversation.at(-1)?.text ?? "";
    if (!tool) return null;
    const base = { language: "fr" as const, intent: "BOOKING_REQUEST" as const, intentLevel: "READY_TO_BOOK" as const };
    const name = /je prends.*je m['’]appelle (\p{L}+) (\p{L}+)/iu.exec(text);
    const offer = request.conversation.flatMap((turn) => (turn.author === "assistant" ? [OFFER.exec(turn.text)] : [])).findLast(Boolean);
    if (name && offer) {
      const [, day, time, serviceSlug] = offer as unknown as [string, string, string, string];
      return {
        ...base,
        reply: "Pensez à arriver 5 minutes en avance.",
        action: { type: "booking", serviceSlug, day, time, isNewClient: true, firstName: name[1]!, lastName: name[2]!, email: null, phone: /0\d(?: ?\d{2}){4}/.exec(text)?.[0] ?? null, notes: null },
      };
    }
    const serviceSlug = /identifiant : ([a-z0-9-]+)\)/.exec(request.establishmentPrompt)?.[1];
    const today = /jour (\d{4}-\d{2}-\d{2})/.exec(request.turnContext)?.[1];
    if (!/un rendez-vous/i.test(text) || !serviceSlug || !today) return null;
    const input = tool.parseInput({ serviceSlug, from: today, to: addIsoDays(today, 21), period: "any" });
    if (!input.success) return null;
    const answer = await tool.run(input.data);
    const first = answer.startsWith("{") ? (JSON.parse(answer) as ScriptedSlots).creneaux_libres?.[0] : undefined;
    if (!first) return null;
    return { ...base, reply: `[Mode test] Créneau libre : jour ${first.jour}, heure ${first.heures[0]} (${serviceSlug}). Je le prends pour vous ?`, action: { type: "none" } };
  }
}
