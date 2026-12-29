import { describe, expect, it } from "vitest";

import { describeSlot, findOpenDays, type OpenDaysInput } from "@/lib/appointments";
import { keepTogether } from "@/lib/format";
import { bookedReply, bookingComplement, findBookingClaim, freeSlotsTool, joinNotes, slotUnavailableReply } from "@/server/ai/booking";
import { applyGuards } from "@/server/ai/guards";
import { runSofiaTurn } from "@/server/ai/orchestrator";
import { buildEstablishmentPrompt, buildTurnContext, PLATFORM_PROMPT } from "@/server/ai/prompt";
import type { BookingAction, SofiaTurn } from "@/server/ai/reply";

import { luminaAgenda, luminaSnapshot } from "../ai/fixtures";
import { ReplayProvider } from "../ai/golden";

const NOW = new Date("2026-10-14T15:00:00Z"); // Wednesday, 16:00 in Lisbon.

const booking: BookingAction = {
  type: "booking",
  serviceSlug: "soin-visage-hydratant",
  day: "2026-10-15",
  time: "15:30",
  isNewClient: true,
  firstName: " Léa ",
  lastName: "Martin",
  email: null,
  phone: "912 345 678",
  notes: null,
};

const turn = (overrides: Partial<SofiaTurn> = {}): SofiaTurn => ({ reply: "À bientôt !", language: "fr", intent: "BOOKING_REQUEST", intentLevel: "READY_TO_BOOK", action: booking, ...overrides });
const context = (overrides: Partial<Parameters<typeof applyGuards>[1]> = {}) => ({
  snapshot: luminaSnapshot(),
  searchHits: [],
  customerEmail: null,
  customerText: "",
  contactKnown: false,
  bookingKnown: false,
  medicalPending: false,
  ...overrides,
});

describe("free days", () => {
  const input: OpenDaysInput = {
    from: "2026-10-14",
    to: "2026-10-16",
    horizon: "2026-12-31",
    period: "any",
    timeZone: "Europe/Lisbon",
    hours: [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, opensAt: "10:00", closesAt: "12:00" })),
    closures: [],
    durationMinutes: 60,
    busy: [],
    availability: { team: [], eligible: [] },
    earliest: new Date("2026-10-14T17:00:00Z"),
  };

  it("lists the free starts of the range, none before the notice", () => {
    expect(findOpenDays(input)).toEqual({
      days: [
        { day: "2026-10-15", times: ["10:00", "10:30", "11:00"] },
        { day: "2026-10-16", times: ["10:00", "10:30", "11:00"] },
      ],
      more: false,
      next: [],
    });
  });

  it("points to the next free days when the range has none", () => {
    const found = findOpenDays({ ...input, from: "2026-10-17", to: "2026-10-18", closures: [{ startsOn: "2026-10-19", endsOn: "2026-10-20" }] });
    expect(found.days).toEqual([]);
    expect(found.next.map((day) => day.day)).toEqual(["2026-10-21", "2026-10-22"]);
  });

  it("keeps to the period asked for, and to the horizon", () => {
    expect(findOpenDays({ ...input, period: "afternoon" }).days).toEqual([]);
    expect(findOpenDays({ ...input, from: "2027-01-04", to: "2027-01-08" })).toEqual({ days: [], more: false, next: [] });
    const long = findOpenDays({ ...input, to: "2026-11-30" });
    expect(long.days).toHaveLength(6);
    expect(long.more).toBe(true);
  });
});

describe("find_free_slots", () => {
  it("reads the agenda for a real service only, and never says who is booked", async () => {
    const looked: unknown[] = [];
    const busy = [{ startsAt: new Date("2026-10-15T08:30:00Z"), endsAt: new Date("2026-10-15T17:00:00Z"), practitionerId: null }];
    const tool = freeSlotsTool(luminaSnapshot(), luminaAgenda(NOW, busy), looked as never);
    expect(tool.parseInput({ serviceSlug: "epilation-dos", from: "2026-10-15", to: "2026-10-15", period: "any" })).toMatchObject({ success: false });
    expect(tool.parseInput({ serviceSlug: "massage-drainant", from: "15/10/2026", to: "2026-10-15", period: "any" })).toMatchObject({ success: false });
    const query = { serviceSlug: "massage-drainant", from: "2026-10-15", to: "2026-10-15", period: "any" };
    const answer = JSON.parse(await tool.run((tool.parseInput(query) as { data: unknown }).data)) as { creneaux_libres: unknown };
    expect(answer.creneaux_libres).toEqual([{ jour: "2026-10-15", libelle: "jeudi 15 octobre", heures: ["18:00"] }]);
    expect(looked).toEqual([query]);
  });
});

describe("booking texts", () => {
  it("announces the slot in the customer's language", () => {
    expect(describeSlot("2026-10-15", "14:00", "fr")).toBe("jeudi 15 octobre à 14 h");
    expect(describeSlot("2026-10-15", "14:30", "pt")).toBe("quinta-feira, 15 de outubro, às 14h30");
    expect(describeSlot("2026-10-15", "09:30", "en")).toMatch(/^Thursday,? 15 October at 09:30$/);
    const details = { firstName: "Léa", serviceName: "Soin du visage", day: "2026-10-15", time: "14:00" };
    expect(bookedReply("fr", details, { emailConfirmation: true, complement: "À bientôt !" })).toBe(
      "C'est réservé, Léa : Soin du visage, jeudi 15 octobre à 14 h. Vous recevez la confirmation par email.\n\nÀ bientôt !",
    );
    expect(bookedReply("pt", details, { emailConfirmation: false, complement: "" })).toBe("Está marcado, Léa: Soin du visage, quinta-feira, 15 de outubro, às 14h00.");
  });

  it("offers the closest free times when the slot is gone", () => {
    const days = [
      { day: "2026-10-15", times: ["09:30", "10:00", "16:00", "16:30", "17:00"] },
      { day: "2026-10-16", times: ["11:00"] },
    ];
    expect(slotUnavailableReply("fr", days, "15:30")).toBe(
      "Ce créneau n'est plus libre. Je peux vous proposer jeudi 15 octobre à 16 h, 16 h 30 ou 17 h ; ou vendredi 16 octobre à 11 h. Qu'est-ce qui vous convient ?",
    );
    expect(slotUnavailableReply("en", [], "15:30")).toBe("That time is no longer free. Which other day would suit you?");
  });

  it("drops the model's own version of the booking, and keeps the useful sentence", () => {
    expect(bookingComplement("C'est réservé pour vous ! Pour une première visite, pensez à arriver 10 minutes en avance. À jeudi, 15 h 30.")).toBe(
      "Pour une première visite, pensez à arriver 10 minutes en avance.",
    );
    expect(bookingComplement("Annulation gratuite jusqu'à 24 h avant. À très bientôt !")).toBe("Annulation gratuite jusqu'à 24 h avant. À très bientôt !");
    expect(bookingComplement("A sua marcação está confirmada. Até breve!")).toBe("Até breve!");
  });

  it("joins the notes for the team without doubling the full stop", () => {
    expect(joinNotes("Acompte de 30 % à prévoir.", "Première visite", null, false)).toBe("Acompte de 30 % à prévoir. Première visite");
    expect(joinNotes(null, " ", undefined)).toBeNull();
  });

  it("keeps French punctuation with its word", () => {
    expect(keepTogether("Un rendez-vous ? À 180 €, 14 h 30 !")).toBe("Un rendez-vous\u00a0? À 180\u00a0€, 14\u00a0h 30\u00a0!");
    expect(keepTogether("What time suits you?")).toBe("What time suits you?");
  });
});

describe("announced bookings", () => {
  it.each([
    "C'est réservé pour jeudi à 15 h.",
    "Votre rendez-vous est bien confirmé.",
    "Je vous ai réservé jeudi à 15 h.",
    "Merci ! Je viens de vous inscrire pour samedi.",
    "Fica marcado para amanhã às 15h.",
    "Já marquei a sua sessão.",
    "You're booked for Thursday.",
    "Your appointment is confirmed.",
  ])("recognises « %s »", (text) => expect(findBookingClaim(text)).not.toBeNull());

  it.each([
    "Souhaitez-vous que je vous réserve ce créneau ?",
    "L'équipe vous écrit dès que votre rendez-vous est confirmé.",
    "Votre rendez-vous n'est pas encore réservé.",
    "Le créneau de 14 h est déjà réservé, je peux vous proposer 15 h.",
    "C'est noté, merci !",
    "Une fois que votre rendez-vous est pris, vous pouvez le déplacer.",
    "A marcação ainda não está confirmada.",
    "Esse horário já está reservado.",
    "They will write to you as soon as your appointment is confirmed.",
    "Is your appointment confirmed?",
  ])("leaves « %s » alone", (text) => expect(findBookingClaim(text)).toBeNull());
});

describe("booking guards", () => {
  it("accepts a complete booking and cleans it", () => {
    const result = applyGuards(turn(), context());
    expect(result.turn.action).toMatchObject({ type: "booking", firstName: "Léa", phone: "+351912345678", day: "2026-10-15", time: "15:30" });
    expect(result.turn.reply).toBe("À bientôt !");
  });

  it("asks for what is missing instead of booking", () => {
    const nameless = applyGuards(turn({ action: { ...booking, firstName: "  " } }), context());
    expect(nameless.turn).toMatchObject({ action: { type: "none" }, reply: expect.stringContaining("À quel nom") });
    const unreachable = applyGuards(turn({ action: { ...booking, phone: "12 34" } }), context());
    expect(unreachable.turn).toMatchObject({ action: { type: "none" }, reply: expect.stringContaining("numéro de téléphone") });
    // A French visitor in Lisbon, without +33: booked, the number is kept as she wrote it.
    expect(applyGuards(turn({ action: { ...booking, phone: "06 39 98 12 34" } }), context()).turn.action).toMatchObject({
      type: "booking",
      phone: null,
      notes: "Téléphone écrit par la cliente, à vérifier : 06 39 98 12 34",
    });
    // Already reachable (WhatsApp, a number written earlier): no question.
    expect(applyGuards(turn({ action: { ...booking, phone: null } }), context({ contactKnown: true })).turn.action.type).toBe("booking");
  });

  it.each([
    ["the establishment confirms its bookings itself", { snapshot: luminaSnapshot({ directBooking: false }) }, booking],
    ["a health question waits for the team", { medicalPending: true }, booking],
    ["the treatment needs a consultation first", {}, { ...booking, serviceSlug: "toxine-botulique" }],
    ["the day does not exist", {}, { ...booking, day: "2026-02-31" }],
  ])("leaves the booking to the team when %s", (_, overrides, action) => {
    const result = applyGuards(turn({ action }), context(overrides));
    expect(result.turn.action).toMatchObject({ type: "booking_request", serviceSlug: action.serviceSlug, firstName: "Léa" });
    expect(result.turn.reply).toContain("Je transmets votre demande à l'équipe");
    expect(findBookingClaim(result.turn.reply)).toBeNull();
  });

  it("keeps the wanted slot in the request", () => {
    const { action } = applyGuards(turn(), context({ medicalPending: true })).turn;
    expect(action).toMatchObject({ preferredDays: ["thursday"], period: "afternoon", notes: "Créneau souhaité : jeudi 15 octobre à 15 h 30. Téléphone : +351 912 345 678. Question de santé en attente de réponse" });
  });

  it("never books on a medical question", () => {
    const result = applyGuards(turn({ intent: "MEDICAL_QUESTION" }), context());
    expect(result.turn.action).toMatchObject({ type: "handoff", reason: "medical" });
    expect(result.turn.reply).toContain("vérifier ce point avec l'équipe");
  });

  it("drops an invented price from the sentence, not the booking", () => {
    const result = applyGuards(turn({ reply: "Le soin est à 12 €. À bientôt !" }), context());
    expect(result.turn).toMatchObject({ reply: "", action: { type: "booking" } });
    expect(result.violations).toHaveLength(1);
  });

  it("never lets an unwritten booking be announced", () => {
    const claim = turn({ reply: "C'est réservé, à jeudi !", action: { type: "none" } });
    const blocked = applyGuards(claim, context());
    expect(blocked).toMatchObject({ replaced: true, turn: { action: { type: "handoff" } } });
    expect(blocked.violations).toEqual([{ kind: "unconfirmed_booking", value: "C'est réservé" }]);
    // She has an appointment: SOFIA may say so.
    expect(applyGuards(claim, context({ bookingKnown: true })).replaced).toBe(false);
  });
});

describe("booking in the prompt", () => {
  it("gives one way of working only", () => {
    const direct = buildEstablishmentPrompt(luminaSnapshot());
    expect(direct).toContain("Tu inscris toi-même les rendez-vous");
    expect(direct).not.toContain("L'équipe confirme elle-même");
    const team = buildEstablishmentPrompt(luminaSnapshot({ directBooking: false }));
    expect(team).toContain("L'équipe confirme elle-même chaque rendez-vous");
    expect(team).not.toContain("Tu inscris toi-même");
    expect(PLATFORM_PROMPT).toContain("Tu ne peux ni déplacer ni annuler un rendez-vous");
  });

  it("knows the appointments ahead and what waits for the team", () => {
    const text = buildTurnContext({
      now: NOW,
      timezone: "Europe/Lisbon",
      channel: "WEBSITE",
      customer: { firstName: "Léa", lastName: null, email: null, isExistingClient: false, optedOut: false, contactKnown: true },
      openingMessages: [],
      humanAlreadyRequested: false,
      upcoming: [{ serviceName: "Soin du visage", startsAt: new Date("2026-10-15T14:30:00Z") }],
      medicalPending: true,
    });
    expect(text).toContain("jour 2026-10-14");
    expect(text).toMatch(/Soin du visage, jeudi 15 octobre à 15:30/);
    expect(text).toContain("ne réserve rien toi-même");
  });

  it("offers the agenda only when SOFIA may book", async () => {
    const tools: string[][] = [];
    class Spy extends ReplayProvider {
      override async generate<T>(request: Parameters<ReplayProvider["generate"]>[0]) {
        tools.push(request.tools.map((tool) => tool.name));
        return super.generate(request) as Promise<never> as ReturnType<ReplayProvider["generate"]> as never as Promise<import("@/server/ai/provider").LlmResult<T>>;
      }
    }
    const input = {
      provider: new Spy({ turn: turn({ action: { type: "none" } }) }),
      conversation: [{ author: "customer" as const, text: "Bonjour" }],
      customer: null,
      channel: "WEBSITE" as const,
      search: async () => [],
      now: NOW,
    };
    await runSofiaTurn({ ...input, snapshot: luminaSnapshot(), agenda: luminaAgenda(NOW) });
    await runSofiaTurn({ ...input, snapshot: luminaSnapshot({ directBooking: false }), agenda: luminaAgenda(NOW) });
    await runSofiaTurn({ ...input, snapshot: luminaSnapshot(), agenda: null });
    expect(tools).toEqual([["search_knowledge_base", "find_free_slots"], ["search_knowledge_base"], ["search_knowledge_base"]]);
  });
});
