import { and, desc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { addIsoDays, isoWeekStart, describeSlot } from "@/lib/appointments";
import { isoDayInZone } from "@/lib/knowledge-dates";
import { ALREADY_ON_FILE } from "@/lib/widget";
import { handleInboundMessage, type InboundOutcome } from "@/server/ai/orchestrator";
import type { LlmProvider, LlmRequest, LlmResult } from "@/server/ai/provider";
import type { BookingAction, SofiaTurn } from "@/server/ai/reply";
import { enableAllAutomations, runAutomations } from "@/server/automations/engine";
import { withTenant } from "@/server/db/context";
import { appointments, auditLogs, businessHours, conversations, followups, leads, messages, notifications, organizations, revenueAttributions, services } from "@/server/db/schema";
import { SOFIA_MAX_UPCOMING } from "@/server/services/sofia-bookings";
import { setSofiaBooking } from "@/server/services/sofia";

import { addMember, createEstablishment, meta } from "./helpers";

/** Answers what the test prepared, after the tool calls it asks for. */
class PreparedProvider implements LlmProvider {
  readonly name = "prepared";
  readonly requests: Array<LlmRequest<unknown>> = [];
  readonly toolAnswers: string[] = [];
  constructor(
    private readonly turn: Partial<SofiaTurn>,
    private readonly lookup: unknown = null,
  ) {}
  async generate<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
    this.requests.push(request as LlmRequest<unknown>);
    if (this.lookup) {
      const tool = request.tools.find((candidate) => candidate.name === "find_free_slots")!;
      const parsed = tool.parseInput(this.lookup);
      if (!parsed.success) throw new Error(parsed.error);
      this.toolAnswers.push(await tool.run(parsed.data));
    }
    return {
      output: request.output.parse({ reply: "À bientôt !", language: "fr", intent: "BOOKING_REQUEST", intentLevel: "READY_TO_BOOK", action: { type: "none" }, ...this.turn }),
      provider: this.name,
      model: "prepared-model",
      usedFallback: false,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
      toolCalls: [],
      latencyMs: 1,
    };
  }
}

const DAY = 24 * 3600 * 1000;
// A Tuesday at least a week ahead: open 10:00 to 13:00.
const tuesday = addIsoDays(isoWeekStart(isoDayInZone(new Date(Date.now() + 14 * DAY), "Europe/Paris")), 1);
let contacts = 0;

describe("SOFIA books appointments", () => {
  let owner: Awaited<ReturnType<typeof createEstablishment>>;
  let organizationId: string;
  let slug: string;

  const inTenant = <T>(work: Parameters<typeof withTenant<T>>[1]) => withTenant(organizationId, work);
  const booking = (overrides: Partial<BookingAction> = {}): BookingAction => ({
    type: "booking",
    serviceSlug: slug,
    day: tuesday,
    time: "10:00",
    isNewClient: true,
    firstName: "Léa",
    lastName: "Martin",
    email: null,
    phone: null,
    notes: null,
    ...overrides,
  });

  async function open(lead: Partial<typeof leads.$inferInsert> = {}) {
    return inTenant(async (tx) => {
      const [created] = await tx
        .insert(leads)
        .values({ organizationId, phone: `+336399802${String((contacts += 1)).padStart(2, "0")}`, source: "WEBSITE", channel: "WEBSITE", ...lead })
        .returning({ id: leads.id });
      const [conversation] = await tx
        .insert(conversations)
        .values({ organizationId, leadId: created!.id, channel: "WEBSITE", lastMessageAt: new Date(), lastInboundAt: new Date() })
        .returning({ id: conversations.id });
      await tx.insert(messages).values({ organizationId, conversationId: conversation!.id, direction: "INBOUND", authorType: "CONTACT", body: "Je prends ce créneau", status: "RECEIVED" });
      return { leadId: created!.id, conversationId: conversation!.id };
    });
  }

  const answer = (conversationId: string, action: SofiaTurn["action"], reply = "À bientôt !") =>
    handleInboundMessage(organizationId, conversationId, { provider: new PreparedProvider({ action, reply }) });
  const booked = (leadId: string) => inTenant((tx) => tx.select().from(appointments).where(eq(appointments.leadId, leadId)));
  const file = (leadId: string) => inTenant(async (tx) => (await tx.select().from(leads).where(eq(leads.id, leadId)))[0]!);
  const lastReply = (conversationId: string) =>
    inTenant(
      async (tx) =>
        (
          await tx
            .select()
            .from(messages)
            .where(and(eq(messages.conversationId, conversationId), eq(messages.authorType, "AI")))
            .orderBy(desc(messages.createdAt))
            .limit(1)
        )[0]!,
    );
  const appointmentOf = (outcome: InboundOutcome) => (outcome.status === "answered" ? outcome.appointmentId : null);

  beforeAll(async () => {
    owner = await createEstablishment("Institut Direct");
    organizationId = owner.organizationId;
    slug = "soin-direct";
    await inTenant(async (tx) => {
      await tx.delete(businessHours).where(eq(businessHours.organizationId, organizationId));
      await tx.insert(businessHours).values([2, 3].map((dayOfWeek) => ({ organizationId, dayOfWeek, opensAt: "10:00", closesAt: "13:00" })));
      await tx.insert(services).values({ organizationId, name: "Soin direct", slug, priceCents: 9000, durationMinutes: 60 });
      await tx.update(organizations).set({ sofiaStatus: "ACTIVE" }).where(eq(organizations.id, organizationId));
      await enableAllAutomations(tx, organizationId, new Date(Date.now() - 60_000));
    });
  });

  afterEach(async () => {
    await inTenant(async (tx) => {
      await tx.delete(revenueAttributions).where(eq(revenueAttributions.organizationId, organizationId));
      await tx.delete(appointments).where(eq(appointments.organizationId, organizationId));
      await tx.update(organizations).set({ sofiaBooksDirectly: true }).where(eq(organizations.id, organizationId));
    });
  });

  it("writes the appointment, says so, and tells the team", async () => {
    const { conversationId, leadId } = await open();
    const outcome = await answer(conversationId, booking({ email: "lea.direct@example.org", notes: "Peau sensible" }), "C'est réservé ! Pensez à arriver 5 minutes en avance.");

    const [appointment, ...others] = await booked(leadId);
    expect(others).toEqual([]);
    expect(appointmentOf(outcome)).toBe(appointment!.id);
    expect(appointment).toMatchObject({ status: "CONFIRMED", source: "AI", createdByType: "AI", conversationId, priceCents: 9000, notes: "Peau sensible. Première visite" });
    expect(isoDayInZone(appointment!.startsAt, "Europe/Paris")).toBe(tuesday);

    const reply = await lastReply(conversationId);
    // The platform's sentence, once, then the useful part of the model's.
    expect(reply.body).toBe(
      `C'est réservé, Léa : Soin direct, ${describeSlot(tuesday, "10:00", "fr")}. Vous recevez la confirmation par email.\n\nPensez à arriver 5 minutes en avance.`,
    );
    expect(reply.aiMetadata).toMatchObject({ appointmentId: appointment!.id, action: { type: "booking" } });
    expect(await file(leadId)).toMatchObject({ status: "BOOKED", firstName: "Léa", lastName: "Martin", email: "lea.direct@example.org" });

    const [conversation] = await inTenant((tx) => tx.select().from(conversations).where(eq(conversations.id, conversationId)));
    expect(conversation!.humanRequestedAt).toBeNull();
    const [notice] = await inTenant((tx) => tx.select().from(notifications).where(eq(notifications.entityId, appointment!.id)));
    expect(notice).toMatchObject({ type: "NEW_APPOINTMENT", title: "SOFIA a pris un rendez-vous : Léa Martin" });
    const [credit] = await inTenant((tx) => tx.select().from(revenueAttributions).where(eq(revenueAttributions.appointmentId, appointment!.id)));
    expect(credit).toMatchObject({ revenueSource: "AI_CONVERSATION", amountCents: 9000 });
    const [audit] = await inTenant((tx) => tx.select().from(auditLogs).where(eq(auditLogs.entityId, appointment!.id)));
    expect(audit).toMatchObject({ action: "appointment.created", actorType: "AI" });
  });

  it("never gives the same hour to two customers, even at the same instant", async () => {
    const [first, second] = [await open(), await open()];
    const outcomes = await Promise.all([answer(first.conversationId, booking()), answer(second.conversationId, booking({ firstName: "Inès" }))]);
    expect(outcomes.map(appointmentOf).filter(Boolean)).toHaveLength(1);

    const loser = appointmentOf(outcomes[0]!) ? second : first;
    expect(await booked(loser.leadId)).toEqual([]);
    const reply = await lastReply(loser.conversationId);
    expect(reply.body).toMatch(/^Ce créneau n'est plus libre\. Je peux vous proposer .+ 11 h/);
    expect(reply.aiMetadata).toMatchObject({ appointmentId: null, action: { type: "none" } });
  });

  it("refuses an hour outside opening hours, a closed day or the past, and offers real times", async () => {
    for (const wrong of [{ time: "20:00" }, { day: addIsoDays(tuesday, 2) }, { day: "2020-01-07" }]) {
      const { conversationId, leadId } = await open();
      expect(appointmentOf(await answer(conversationId, booking(wrong)))).toBeNull();
      expect(await booked(leadId)).toEqual([]);
      expect((await lastReply(conversationId)).body).not.toContain("réservé");
    }
  });

  it("does not book twice when the customer confirms twice", async () => {
    const { conversationId, leadId } = await open();
    const first = appointmentOf(await answer(conversationId, booking()));
    await inTenant((tx) => tx.insert(messages).values({ organizationId, conversationId, direction: "INBOUND", authorType: "CONTACT", body: "Oui, 10 h", status: "RECEIVED" }));
    const second = appointmentOf(await answer(conversationId, booking()));
    expect(second).toBe(first);
    expect(await booked(leadId)).toHaveLength(1);
  });

  it("stops one contact from filling the agenda", async () => {
    const { conversationId, leadId } = await open();
    const days = [tuesday, addIsoDays(tuesday, 1), addIsoDays(tuesday, 7), addIsoDays(tuesday, 8)];
    for (const day of days) {
      await answer(conversationId, booking({ day }));
      await inTenant((tx) => tx.insert(messages).values({ organizationId, conversationId, direction: "INBOUND", authorType: "CONTACT", body: "Encore un", status: "RECEIVED" }));
    }
    expect(await booked(leadId)).toHaveLength(SOFIA_MAX_UPCOMING);
    // The fourth is a request: the team decides.
    expect((await lastReply(conversationId)).body).toContain("Je transmets votre demande à l'équipe");
    const [conversation] = await inTenant((tx) => tx.select().from(conversations).where(eq(conversations.id, conversationId)));
    expect(conversation!.humanRequestedAt).not.toBeNull();
  });

  it("asks how to reach a customer nobody can call back", async () => {
    const { conversationId, leadId } = await open({ phone: null });
    await answer(conversationId, booking());
    expect(await booked(leadId)).toEqual([]);
    expect((await lastReply(conversationId)).body).toContain("un numéro de téléphone ou une adresse email");
  });

  it("answers a returning client whose email is already on another file", async () => {
    await open({ email: "habituee@example.org", firstName: "Nora" });
    // By request (the team confirms) as by booking: neither may fail on the duplicate.
    const request = await open({ phone: null });
    const requested = await answer(
      request.conversationId,
      { type: "booking_request", serviceSlug: slug, isNewClient: false, preferredDays: ["tuesday"], period: "morning", firstName: "Nora", lastName: "Petit", email: "habituee@example.org", notes: null },
      "Merci Nora, je transmets votre demande à l'équipe.",
    );
    expect(requested.status).toBe("answered");
    expect(await file(request.leadId)).toMatchObject({ firstName: "Nora", email: null, status: "BOOKING_PENDING" });

    const direct = await open({ phone: null });
    await answer(direct.conversationId, booking({ firstName: "Nora", email: "habituee@example.org", isNewClient: false }));
    const [appointment] = await booked(direct.leadId);
    expect(appointment!.notes).toBe("Coordonnées données, déjà sur une autre fiche : habituee@example.org");
    expect((await lastReply(direct.conversationId)).body).not.toContain("confirmation par email");
  });

  it("knows the details the website chat already set aside", async () => {
    const { conversationId, leadId } = await open({ phone: null });
    const note = `${ALREADY_ON_FILE} : 06 39 98 00 00. Vérifiez qu'il s'agit de la même cliente.`;
    await inTenant((tx) => tx.insert(messages).values({ organizationId, conversationId, direction: "OUTBOUND", authorType: "SYSTEM", body: note, status: "SENT", createdAt: new Date(Date.now() - 1000) }));
    await answer(conversationId, booking());
    expect((await booked(leadId))[0]!.notes).toContain("06 39 98 00 00");
  });

  it("waits for the team after a health question", async () => {
    const { conversationId, leadId } = await open();
    await answer(conversationId, { type: "handoff", reason: "medical", urgency: "normal", summary: "Enceinte, demande si le soin est possible." }, "Je vérifie ce point avec l'équipe.");
    await inTenant((tx) => tx.insert(messages).values({ organizationId, conversationId, direction: "INBOUND", authorType: "CONTACT", body: "Mettez-moi quand même mardi 10 h", status: "RECEIVED" }));
    await answer(conversationId, booking());
    expect(await booked(leadId)).toEqual([]);
    expect((await lastReply(conversationId)).body).toContain("Je transmets votre demande à l'équipe");

    // The team answered: SOFIA may book again.
    await inTenant(async (tx) => {
      await tx.insert(messages).values({ organizationId, conversationId, direction: "OUTBOUND", authorType: "USER", authorUserId: owner.userId, body: "Aucun souci avec ce soin.", status: "SENT" });
      await tx.insert(messages).values({ organizationId, conversationId, direction: "INBOUND", authorType: "CONTACT", body: "Parfait, mardi 10 h", status: "RECEIVED", createdAt: new Date(Date.now() + 1000) });
    });
    await answer(conversationId, booking());
    expect(await booked(leadId)).toHaveLength(1);
  });

  it("leaves every booking to the team when the establishment prefers it", async () => {
    const staff = await addMember(organizationId, "STAFF");
    await expect(setSofiaBooking(staff.ctx, false, meta)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await setSofiaBooking(owner.ctx, false, meta);

    const { conversationId, leadId } = await open();
    const provider = new PreparedProvider({ action: booking() });
    await handleInboundMessage(organizationId, conversationId, { provider });
    expect(provider.requests[0]!.tools.map((tool) => tool.name)).not.toContain("find_free_slots");
    expect(await booked(leadId)).toEqual([]);
    expect(await file(leadId)).toMatchObject({ status: "BOOKING_PENDING" });
  });

  it("offers the free times of the real agenda", async () => {
    const taken = await open();
    await answer(taken.conversationId, booking({ time: "11:00" }));
    const { conversationId } = await open();
    const provider = new PreparedProvider({ reply: "10 h ou 12 h ?" }, { serviceSlug: slug, from: tuesday, to: tuesday, period: "any" });
    await handleInboundMessage(organizationId, conversationId, { provider });
    expect(JSON.parse(provider.toolAnswers[0]!)).toMatchObject({ creneaux_libres: [{ jour: tuesday, heures: ["10:00", "12:00"] }] });
    // Nothing about who took the other hour.
    expect(provider.toolAnswers[0]).not.toContain("Léa");
  });

  it("sends the confirmation email as soon as the automations run", async () => {
    const { conversationId } = await open();
    const appointmentId = appointmentOf(await answer(conversationId, booking({ email: "confirmation.direct@example.org" })));
    await runAutomations(organizationId);
    const sent = await inTenant((tx) => tx.select().from(followups).where(and(eq(followups.appointmentId, appointmentId!), eq(followups.automationType, "APPOINTMENT_CONFIRMATION"))));
    expect(sent.map((followup) => followup.status)).toEqual(["SENT"]);
  });
});
