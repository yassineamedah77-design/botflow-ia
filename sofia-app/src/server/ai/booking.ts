import { z } from "zod";

import { clockToMinutes, describeDay, describeSlot, describeTime, parseIsoDay, type OpenDay } from "@/lib/appointments";
import { formatPhone } from "@/lib/phone";
import type { AgendaReader, SlotQuery } from "@/server/services/sofia-bookings";

import type { KnowledgeSnapshot } from "./knowledge";
import type { LlmTool } from "./provider";
import { WEEKDAYS, type BookingAction, type BookingRequestAction, type ReplyLanguage } from "./reply";

/*
 * SOFIA and the agenda. She looks at free slots with a read-only tool, and
 * proposes a booking as an action; the code writes it, and writes the
 * sentence that announces it. Whatever the model says about a booking is
 * never sent as such: only an appointment that exists is announced.
 */

// ─── Looking at the agenda ──────────────────────────────────────────────────

const ISO_DAY = z.string().refine((value) => parseIsoDay(value) !== null);
const slotInput = z.object({ serviceSlug: z.string().min(1).max(200), from: ISO_DAY, to: ISO_DAY, period: z.enum(["morning", "afternoon", "any"]) }).strict();

const forModel = (days: OpenDay[]) => days.map(({ day, times }) => ({ jour: day, libelle: describeDay(day, "fr"), heures: times }));

/** The free starts of the real agenda, for one service. Never who else is booked. */
export function freeSlotsTool(snapshot: KnowledgeSnapshot, agenda: AgendaReader, looked: SlotQuery[]): LlmTool {
  return {
    name: "find_free_slots",
    description:
      "Donne les créneaux réellement libres de l'agenda de l'établissement pour une prestation, entre deux jours inclus. " +
      "Appelle cet outil avant toute phrase sur une disponibilité et avant l'action booking. " +
      "Si rien n'est libre dans la période, il renvoie les prochains jours libres. Les heures sont celles de l'établissement.",
    inputSchema: {
      type: "object",
      properties: {
        serviceSlug: { type: "string", description: "Identifiant exact de la prestation, tel qu'écrit dans la fiche." },
        from: { type: "string", description: "Premier jour souhaité, au format AAAA-MM-JJ." },
        to: { type: "string", description: "Dernier jour souhaité, au format AAAA-MM-JJ (le même jour si la cliente en veut un précis ; une à deux semaines plus tard si elle est flexible)." },
        period: { type: "string", enum: ["morning", "afternoon", "any"], description: "Moment de la journée souhaité ; any si elle n'a pas de préférence." },
      },
      required: ["serviceSlug", "from", "to", "period"],
      additionalProperties: false,
    },
    parseInput: (input) => {
      const parsed = slotInput.safeParse(input);
      if (!parsed.success) return { success: false, error: "serviceSlug, from (AAAA-MM-JJ), to (AAAA-MM-JJ) and period (morning, afternoon, any) are required" };
      if (!snapshot.services.some((service) => service.slug === parsed.data.serviceSlug)) return { success: false, error: "Unknown serviceSlug: use an identifier written in the establishment's services" };
      return { success: true, data: parsed.data };
    },
    run: async (input) => {
      const query = input as SlotQuery;
      const found = await agenda(query);
      looked.push(query);
      if (!found) {
        return (
          "L'agenda de l'établissement est illisible en ce moment. Ne propose aucun horaire et n'utilise pas booking : " +
          "recueille la prestation, les jours souhaités, le nom et un contact, puis utilise booking_request. Dis à la cliente que l'équipe lui confirme le rendez-vous, sans parler de panne."
        );
      }
      if (found.days.length > 0) return JSON.stringify({ creneaux_libres: forModel(found.days), autres_jours_libres_ensuite: found.more });
      if (found.next.length > 0) return JSON.stringify({ creneaux_libres: [], message: "Rien de libre dans cette période.", prochains_jours_libres: forModel(found.next) });
      return "Aucun créneau libre dans les trois prochains mois : utilise booking_request, l'équipe trouvera une solution.";
    },
  };
}

// ─── What the customer reads ────────────────────────────────────────────────

const TEXTS = {
  fr: {
    booked: (name: string, service: string, slot: string) => `C'est réservé, ${name} : ${service}, ${slot}.`,
    email: "Vous recevez la confirmation par email.",
    unavailable: "Ce créneau n'est plus libre.",
    offer: (slots: string) => `Je peux vous proposer ${slots}. Qu'est-ce qui vous convient ?`,
    otherDay: "Quel autre jour vous conviendrait ?",
    or: " ou ",
    at: " à ",
    askName: "Avec plaisir. À quel nom dois-je inscrire le rendez-vous (prénom et nom) ?",
    askContact: "Il me manque juste un numéro de téléphone ou une adresse email pour inscrire votre rendez-vous. Lequel puis-je noter ?",
    teamConfirms: (slot: string | null) => `Je transmets votre demande à l'équipe${slot ? ` (${slot})` : ""}. Elle vous confirme le rendez-vous très vite.`,
  },
  pt: {
    booked: (name: string, service: string, slot: string) => `Está marcado, ${name}: ${service}, ${slot}.`,
    email: "Vai receber a confirmação por email.",
    unavailable: "Esse horário já não está livre.",
    offer: (slots: string) => `Posso propor-lhe ${slots}. Qual prefere?`,
    otherDay: "Que outro dia lhe daria jeito?",
    or: " ou ",
    at: ", às ",
    askName: "Com todo o gosto. Em que nome faço a marcação (nome e apelido)?",
    askContact: "Falta-me apenas um número de telemóvel ou um endereço de email para fazer a marcação. Qual posso registar?",
    teamConfirms: (slot: string | null) => `Vou transmitir o seu pedido à equipa${slot ? ` (${slot})` : ""}. Ela confirma-lhe a marcação muito em breve.`,
  },
  en: {
    booked: (name: string, service: string, slot: string) => `You're booked, ${name}: ${service}, ${slot}.`,
    email: "You will receive the confirmation by email.",
    unavailable: "That time is no longer free.",
    offer: (slots: string) => `I can offer you ${slots}. What suits you best?`,
    otherDay: "Which other day would suit you?",
    or: " or ",
    at: " at ",
    askName: "With pleasure. What name should I put the appointment under (first and last name)?",
    askContact: "I just need a phone number or an email address to book your appointment. Which one may I note?",
    teamConfirms: (slot: string | null) => `I'm passing your request on to the team${slot ? ` (${slot})` : ""}. They will confirm the appointment very soon.`,
  },
} as const;

function joinChoices(choices: string[], or: string) {
  return choices.length < 2 ? (choices[0] ?? "") : `${choices.slice(0, -1).join(", ")}${or}${choices.at(-1)}`;
}

/** The three free times closest to the one she wanted. */
function nearestTimes(times: string[], wanted: string) {
  const target = clockToMinutes(wanted);
  return [...times]
    .sort((a, b) => Math.abs(clockToMinutes(a) - target) - Math.abs(clockToMinutes(b) - target))
    .slice(0, 3)
    .sort();
}

export function bookedReply(language: ReplyLanguage, booking: { firstName: string; serviceName: string; day: string; time: string }, options: { emailConfirmation: boolean; complement: string }) {
  const texts = TEXTS[language];
  const announcement = [texts.booked(booking.firstName, booking.serviceName, describeSlot(booking.day, booking.time, language)), options.emailConfirmation ? texts.email : null].filter(Boolean).join(" ");
  return options.complement ? `${announcement}\n\n${options.complement}` : announcement;
}

export function slotUnavailableReply(language: ReplyLanguage, days: OpenDay[], wanted: string) {
  const texts = TEXTS[language];
  if (days.length === 0) return `${texts.unavailable} ${texts.otherDay}`;
  const offers = days.map(({ day, times }) => `${describeDay(day, language)}${texts.at}${joinChoices(nearestTimes(times, wanted).map((time) => describeTime(time, language)), texts.or)}`);
  return `${texts.unavailable} ${texts.offer(offers.join(language === "en" ? "; or " : " ; ou "))}`;
}

export const askNameReply = (language: ReplyLanguage) => TEXTS[language].askName;
export const askContactReply = (language: ReplyLanguage) => TEXTS[language].askContact;
export const teamConfirmsReply = (language: ReplyLanguage, slot: { day: string; time: string } | null) => TEXTS[language].teamConfirms(slot && describeSlot(slot.day, slot.time, language));

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The day and time of a booking, when both are real. */
export function bookingSlot(action: BookingAction): { day: string; time: string } | null {
  return parseIsoDay(action.day) && CLOCK.test(action.time) ? { day: action.day, time: action.time } : null;
}

/** One line for the team from what the model and the platform have to say; the model may end its part with a full stop. */
export function joinNotes(...parts: Array<string | null | undefined | false>): string | null {
  return parts.flatMap((part) => (part && part.trim().replace(/[.\s]+$/, "")) || []).join(". ") || null;
}

/** A booking the team has to confirm after all: nothing the customer said is lost, and she is told who answers. */
export function toTeamRequest(action: BookingAction, language: ReplyLanguage, note: string | null = null): { reply: string; action: BookingRequestAction } {
  const slot = bookingSlot(action);
  const wish = slot ? `Créneau souhaité : ${describeSlot(slot.day, slot.time, "fr")}` : null;
  return {
    reply: teamConfirmsReply(language, slot),
    action: {
      type: "booking_request",
      serviceSlug: action.serviceSlug,
      isNewClient: action.isNewClient,
      preferredDays: slot ? [WEEKDAYS[parseIsoDay(slot.day)!.weekday - 1]!] : [],
      period: slot ? (clockToMinutes(slot.time) < 12 * 60 ? "morning" : "afternoon") : "any",
      firstName: action.firstName,
      lastName: action.lastName,
      email: action.email,
      notes: joinNotes(action.notes, wish, action.phone && `Téléphone : ${formatPhone(action.phone)}`, note),
    },
  };
}

// ─── What the model must not announce ───────────────────────────────────────

/** "C'est réservé", in the three languages. Only the code may write it. */
const CLAIMS = [
  /\bc['’]est (?:bien |donc |désormais |maintenant )?(?:réservé|confirmé|bloqué|booké)/iu,
  /\b(?:rendez-vous|rdv|réservation|séance|votre créneau|votre place) (?:est|a été|a bien été) (?:bien |donc |désormais |maintenant )?(?:réservé|confirmé|enregistré|pris|fixé|bloqué|inscrit)/iu,
  /\bje (?:vous ai|l['’]ai|viens de vous) (?:bien )?(?:réserv|inscri|bloqu|book)/iu,
  /\bj['’]ai (?:bien )?(?:réservé|bloqué|inscrit)/iu,
  /\bvous êtes (?:bien )?inscrit/iu,
  /(?<!não )\b(?:está|fica|ficou|foi) (?:já |agora )?(?:marcad|reservad|confirmad|agendad)[oa]/iu,
  /\b(?:marquei|reservei|agendei)\b/iu,
  /\byou(?:['’]re| are) (?:all set|(?:now )?(?:booked|confirmed))/iu,
  /\bi(?:['’]ve| have) (?:just )?(?:booked|reserved|scheduled)/iu,
  /\b(?:appointment|booking|your slot) (?:is|has been) (?:now )?(?:booked|confirmed|reserved|scheduled)/iu,
];
/** "Dès que votre rendez-vous est confirmé": a promise about later, not an announcement. */
const CONDITION = /\b(?:dès que|une fois|quand|lorsque|si|avant que|assim que|quando|logo que|se|as soon as|once|when|until|if|after)\b/iu;
/** "Esse horário já está reservado": taken by someone else. */
const TAKEN = /\b(?:ce créneau|cet horaire|esse horário|este horário|that slot|this slot|that time)\b/iu;

const announces = (sentence: string) => {
  for (const pattern of CLAIMS) {
    const match = pattern.exec(sentence);
    if (match && !sentence.trim().endsWith("?") && !TAKEN.test(sentence) && !CONDITION.test(sentence.slice(0, match.index))) return match[0];
  }
  return null;
};

const sentences = (text: string) => text.match(/[^.!?…\n]+[.!?…\n]*\s*|[.!?…\n]+\s*/gu) ?? [];

/** The fragment announcing a booking, if the text announces one. */
export function findBookingClaim(text: string): string | null {
  for (const sentence of sentences(text)) {
    const claim = announces(sentence);
    if (claim) return claim;
  }
  return null;
}

const WHEN =
  /\b(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|segunda|terça|quarta|quinta|sexta|sábado|domingo|amanhã|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow)|\b(?:[01]?\d|2[0-3]) ?h(?: ?\d{2})?\b|\b\d{1,2}:\d{2}\b|\b\d{1,2} ?[ap]m\b/iu;

/**
 * What the model adds after the announcement, without its own version of it:
 * a sentence naming a day, a time or a booking could contradict the agenda.
 */
export function bookingComplement(reply: string) {
  return sentences(reply)
    .filter((sentence) => !WHEN.test(sentence) && !announces(sentence))
    .join("")
    .trim();
}
