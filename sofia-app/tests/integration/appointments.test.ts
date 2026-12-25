import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { addIsoDays, isoWeekStart } from "@/lib/appointments";
import { isoDayInZone } from "@/lib/knowledge-dates";
import { leadFormSchema } from "@/lib/validation/leads";
import { withTenant } from "@/server/db/context";
import {
  appointments,
  businessClosures,
  businessHours,
  conversations,
  leads,
  messages,
  notifications,
  organizations,
  practitioners,
  revenueAttributions,
  services,
} from "@/server/db/schema";
import { getMessageHours, getServiceBreakdown, getSourceBreakdown } from "@/server/services/analytics";
import { createAppointment, getFreeSlots, listAppointments, moveAppointment, searchLeadOptions, setAppointmentOutcome } from "@/server/services/appointments";
import { createLead } from "@/server/services/leads";
import { handleInboundMessage } from "@/server/ai/orchestrator";

import { addMember, createEstablishment, meta } from "./helpers";

const DAY = 24 * 3600 * 1000;
const lead = (firstName: string, phone: string) =>
  leadFormSchema.parse({
    firstName,
    lastName: "Test",
    phone,
    email: "",
    instagramHandle: "",
    source: "MANUAL",
    interestedServiceId: "",
    potentialValue: "",
    assignedToUserId: "",
    marketingConsent: "UNKNOWN",
  });

describe("appointments", () => {
  let owner: Awaited<ReturnType<typeof createEstablishment>>;
  let staff: Awaited<ReturnType<typeof addMember>>;
  let organizationId: string;
  let serviceId: string;
  let emma: string;
  let jade: string;
  // A Tuesday at least a week ahead.
  const tuesday = addIsoDays(isoWeekStart(isoDayInZone(new Date(Date.now() + 14 * DAY), "Europe/Paris")), 1);
  const booking = (leadId: string, time: string, day = tuesday) => ({ leadId, serviceId, practitionerId: null, day, time, notes: null });
  const afterwards = new Date(Date.now() + 40 * DAY);

  beforeAll(async () => {
    owner = await createEstablishment("Institut Agenda");
    organizationId = owner.organizationId;
    staff = await addMember(organizationId, "STAFF", "Léa Équipe");
    await withTenant(organizationId, async (tx) => {
      await tx.delete(businessHours).where(eq(businessHours.organizationId, organizationId));
      await tx.insert(businessHours).values([2, 3].map((dayOfWeek) => ({ organizationId, dayOfWeek, opensAt: "10:00", closesAt: "13:00" })));
      const [service] = await tx.insert(services).values({ organizationId, name: "Soin test", slug: "soin-test", priceCents: 9000, durationMinutes: 60 }).returning({ id: services.id });
      serviceId = service!.id;
    });
    emma = (await createLead(owner.ctx, lead("Emma", "06 39 98 10 01"), meta)).id;
    jade = (await createLead(owner.ctx, lead("Jade", "06 39 98 10 02"), meta)).id;
  });

  const slots = (day: string, excludeId: string | null = null) => getFreeSlots(owner.ctx, { serviceId, practitionerId: null, day, excludeId });
  const read = (id: string) => withTenant(organizationId, async (tx) => (await tx.select().from(appointments).where(eq(appointments.id, id)))[0]!);
  const credit = (id: string) => withTenant(organizationId, async (tx) => (await tx.select().from(revenueAttributions).where(eq(revenueAttributions.appointmentId, id)))[0]);
  const contact = (id: string) => withTenant(organizationId, async (tx) => (await tx.select().from(leads).where(eq(leads.id, id)))[0]!);

  it("offers slots inside opening hours only, and none on a closed day", async () => {
    expect(await slots(tuesday)).toEqual(["10:00", "10:30", "11:00", "11:30", "12:00"]);
    expect(await slots(addIsoDays(tuesday, 2))).toEqual([]);
    await withTenant(organizationId, (tx) => tx.insert(businessClosures).values({ organizationId, startsOn: addIsoDays(tuesday, 1), endsOn: addIsoDays(tuesday, 1) }));
    expect(await slots(addIsoDays(tuesday, 1))).toEqual([]);
  });

  it("never books the same slot twice, even at the same moment", async () => {
    const results = await Promise.allSettled([
      createAppointment(owner.ctx, booking(emma, "10:00"), meta),
      createAppointment(staff.ctx, booking(jade, "10:30"), meta),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const refused = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(refused.reason).toMatchObject({ code: "CONFLICT" });
    const rows = await withTenant(organizationId, (tx) => tx.select().from(appointments));
    expect(rows).toHaveLength(1);
    await setAppointmentOutcome(owner.ctx, { appointmentId: rows[0]!.id, outcome: "CANCELLED" }, meta);
    expect(await slots(tuesday)).toContain("10:00");
  });

  it("frees the old slot when an appointment moves", async () => {
    const { id } = await createAppointment(owner.ctx, booking(emma, "11:00"), meta);
    expect((await contact(emma)).status).toBe("BOOKED");
    expect(await slots(tuesday)).toEqual(["10:00", "12:00"]);
    const moved = await moveAppointment(staff.ctx, { appointmentId: id, day: tuesday, time: "11:30" }, meta);
    expect((await read(id)).status).toBe("RESCHEDULED");
    expect(await read(moved.id)).toMatchObject({ status: "CONFIRMED", rescheduledFromId: id, source: "STAFF", priceCents: 9000 });
    expect(await slots(tuesday)).toEqual(["10:00", "10:30"]);

    await expect(setAppointmentOutcome(owner.ctx, { appointmentId: moved.id, outcome: "COMPLETED" }, meta)).rejects.toThrow(/pas encore eu lieu/);
    await setAppointmentOutcome(owner.ctx, { appointmentId: moved.id, outcome: "COMPLETED" }, meta, afterwards);
    // Booked by the team alone: turnover, but nothing credited to SOFIA.
    expect(await credit(moved.id)).toBeUndefined();
    expect(await contact(emma)).toMatchObject({ status: "COMPLETED", isExistingClient: true, visitCount: 1, lifetimeValueCents: 9000, generatedValueCents: 0 });
    await expect(setAppointmentOutcome(owner.ctx, { appointmentId: moved.id, outcome: "CANCELLED" }, meta)).rejects.toThrow(/déjà clos/);
  });

  it("credits SOFIA for the request she collected, once the client came", async () => {
    const conversationId = await withTenant(organizationId, async (tx) => {
      const [conversation] = await tx.insert(conversations).values({ organizationId, leadId: jade, channel: "WEBSITE" }).returning({ id: conversations.id });
      await tx.insert(messages).values({
        organizationId,
        conversationId: conversation!.id,
        direction: "OUTBOUND",
        authorType: "AI",
        body: "C'est noté.",
        status: "SENT",
        aiMetadata: { action: { type: "booking_request" } },
      });
      return conversation!.id;
    });
    const { id } = await createAppointment(staff.ctx, booking(jade, "10:00", addIsoDays(tuesday, 7)), meta);
    expect(await read(id)).toMatchObject({ source: "AI", conversationId, createdByUserId: staff.userId });
    expect(await credit(id)).toMatchObject({ status: "ESTIMATED", amountCents: 9000, attributionType: "APPOINTMENT_GENERATED" });

    const moved = await moveAppointment(staff.ctx, { appointmentId: id, day: addIsoDays(tuesday, 7), time: "11:00" }, meta);
    expect(await credit(id)).toBeUndefined();
    await setAppointmentOutcome(staff.ctx, { appointmentId: moved.id, outcome: "COMPLETED" }, meta, afterwards);
    expect(await credit(moved.id)).toMatchObject({ status: "CONFIRMED" });
    expect((await contact(jade)).generatedValueCents).toBe(9000);

    // The next appointment is the team's: the request was already answered.
    const next = await createAppointment(staff.ctx, booking(jade, "10:00", addIsoDays(tuesday, 14)), meta);
    expect(await read(next.id)).toMatchObject({ source: "STAFF" });
    await setAppointmentOutcome(staff.ctx, { appointmentId: next.id, outcome: "NO_SHOW" }, meta, afterwards);
    expect((await contact(jade)).status).toBe("NO_SHOW");
    const told = await withTenant(organizationId, (tx) =>
      tx.select({ type: notifications.type }).from(notifications).where(and(eq(notifications.userId, owner.userId), eq(notifications.type, "NO_SHOW"))),
    );
    expect(told).toHaveLength(1);
  });

  it("assigns the first free practitioner and respects the team's size", async () => {
    const day = addIsoDays(tuesday, 21);
    await withTenant(organizationId, (tx) => tx.insert(practitioners).values([{ organizationId, name: "Ana" }, { organizationId, name: "Béa" }]));
    const first = await createAppointment(owner.ctx, booking(emma, "10:00", day), meta);
    const second = await createAppointment(owner.ctx, booking(jade, "10:00", day), meta);
    const assigned = [(await read(first.id)).practitionerId, (await read(second.id)).practitionerId];
    expect(new Set(assigned).size).toBe(2);
    expect(assigned).not.toContain(null);
    await expect(createAppointment(owner.ctx, booking(emma, "10:30", day), meta)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("keeps establishments apart", async () => {
    const other = await createEstablishment("Autre institut");
    expect(await searchLeadOptions(other.ctx, "Emma")).toEqual([]);
    expect((await searchLeadOptions(owner.ctx, "0639981001")).map((option) => option.id)).toEqual([emma]);
    await expect(createAppointment(other.ctx, booking(emma, "10:00"), meta)).rejects.toMatchObject({ code: "VALIDATION" });
    const range = { from: new Date(0), to: new Date(Date.now() + 400 * DAY) };
    expect(await withTenant(other.organizationId, (tx) => listAppointments(tx, other.organizationId, range))).toEqual([]);
  });

  it("adds up the analytics from the agenda and the messages", async () => {
    const range = { from: new Date(0), to: new Date(Date.now() + 400 * DAY) };
    const { breakdown, sources } = await withTenant(organizationId, async (tx) => ({
      breakdown: await getServiceBreakdown(tx, organizationId, range),
      sources: await getSourceBreakdown(tx, organizationId, range),
    }));
    // 2 honoured, 1 no-show, 2 to come; moved and cancelled ones are not counted.
    expect(breakdown).toEqual([{ id: serviceId, name: "Soin test", appointments: 5, honoured: 2, noShows: 1, revenueCents: 18000 }]);
    expect(sources).toEqual([{ source: "MANUAL", leads: 2, booked: 2 }]);

    await withTenant(organizationId, async (tx) => {
      const [conversation] = await tx.select({ id: conversations.id }).from(conversations).limit(1);
      const received = (createdAt: string) => ({
        organizationId,
        conversationId: conversation!.id,
        direction: "INBOUND" as const,
        authorType: "CONTACT" as const,
        body: "Bonjour",
        status: "RECEIVED" as const,
        createdAt: new Date(createdAt),
      });
      // Tuesday 11 h 15 (open) and Tuesday 21 h 40 (closed), Paris time.
      await tx.insert(messages).values([received("2026-06-02T09:15:00Z"), received("2026-06-02T19:40:00Z")]);
    });
    const hours = await withTenant(organizationId, (tx) => getMessageHours(tx, organizationId, range, "Europe/Paris"));
    expect(hours).toMatchObject({ total: 2, outsideHours: 1 });
    expect([hours.grid[2]![11], hours.grid[2]![21]]).toEqual([1, 1]);
  });

  it("tells the team when the model fails in an unexpected way, instead of leaving the customer waiting", async () => {
    const conversationId = await withTenant(organizationId, async (tx) => {
      await tx.update(organizations).set({ sofiaStatus: "ACTIVE" }).where(eq(organizations.id, organizationId));
      const [conversation] = await tx.insert(conversations).values({ organizationId, leadId: emma, channel: "WEBSITE" }).returning({ id: conversations.id });
      await tx.insert(messages).values({ organizationId, conversationId: conversation!.id, direction: "INBOUND", authorType: "CONTACT", body: "Bonjour ?", status: "RECEIVED" });
      return conversation!.id;
    });
    const broken = { name: "broken", generate: () => Promise.reject(new Error("boom")) };
    expect(await handleInboundMessage(organizationId, conversationId, { provider: broken })).toEqual({ status: "failed", reason: "unavailable" });
    const [conversation] = await withTenant(organizationId, (tx) => tx.select().from(conversations).where(eq(conversations.id, conversationId)));
    expect(conversation!.humanRequestedAt).not.toBeNull();
  });
});
