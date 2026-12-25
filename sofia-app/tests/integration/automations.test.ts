import { and, eq, like } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { addIsoDays, isoWeekStart } from "@/lib/appointments";
import { isoDayInZone } from "@/lib/knowledge-dates";
import { runAllAutomations, runAutomations } from "@/server/automations/engine";
import { findUnsubscribeTarget, unsubscribe } from "@/server/automations/unsubscribe";
import { withTenant } from "@/server/db/context";
import {
  appointments,
  businessHours,
  businessProfiles,
  campaignRecipients,
  campaigns,
  conversations,
  followups,
  leads,
  messages,
  notifications,
  organizations,
  revenueAttributions,
  services,
} from "@/server/db/schema";
import { createAppointment, moveAppointment, setAppointmentOutcome } from "@/server/services/appointments";
import { campaignSchema, followUpNow, getAutomationsOverview, getCampaignAudience, launchCampaign, saveAutomation, stopCampaign } from "@/server/services/automations";

import { addMember, createEstablishment, lastEmailTo, linkFrom, mailbox, meta, uniqueEmail } from "./helpers";

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

describe("automatic emails", () => {
  let owner: Awaited<ReturnType<typeof createEstablishment>>;
  let organizationId: string;
  let serviceId: string;
  const tuesday = addIsoDays(isoWeekStart(isoDayInZone(new Date(Date.now() + 14 * DAY), "Europe/Paris")), 1);
  /** Noon in Paris, whatever the hour the tests run at: inside every sending window. */
  const noon = (days: number) => {
    const date = new Date(Date.now() + days * DAY);
    date.setUTCHours(11, 0, 0, 0);
    return date;
  };

  const tenant = <T>(run: Parameters<typeof withTenant<T>>[1]) => withTenant(organizationId, run);
  const addLead = async (firstName: string, values: Partial<typeof leads.$inferInsert> = {}) => {
    const email = uniqueEmail(firstName.toLowerCase());
    const [row] = await tenant((tx) => tx.insert(leads).values({ organizationId, firstName, email, source: "MANUAL", ...values }).returning({ id: leads.id }));
    return { id: row!.id, email: values.email === null ? "" : email };
  };
  const book = (leadId: string, time: string, day = tuesday) => createAppointment(owner.ctx, { leadId, serviceId, practitionerId: null, day, time, notes: null }, meta);
  const emailsTo = (address: string) => mailbox.sent.filter((message) => message.to === address);
  const enable = (type: string, delays: number[] = [], now?: Date) => saveAutomation(owner.ctx, { type, isEnabled: true, delays }, meta, now);
  const disable = (type: string) => saveAutomation(owner.ctx, { type, isEnabled: false, delays: [] }, meta);

  beforeAll(async () => {
    owner = await createEstablishment("Institut Relance");
    organizationId = owner.organizationId;
    await tenant(async (tx) => {
      await tx.delete(businessHours).where(eq(businessHours.organizationId, organizationId));
      await tx.insert(businessHours).values([2, 3].map((dayOfWeek) => ({ organizationId, dayOfWeek, opensAt: "10:00", closesAt: "19:00" })));
      const [service] = await tx.insert(services).values({ organizationId, name: "Soin discret", slug: "soin-discret", priceCents: 9000, durationMinutes: 30 }).returning({ id: services.id });
      serviceId = service!.id;
    });
  });

  beforeEach(async () => {
    for (const type of ["APPOINTMENT_CONFIRMATION", "APPOINTMENT_REMINDER", "NO_SHOW_RECOVERY", "LEAD_RECOVERY"]) await disable(type);
  });

  it("is off by default, needs a way to be reached, and only managers switch it", async () => {
    await expect(enable("APPOINTMENT_CONFIRMATION")).rejects.toThrow(/téléphone/);
    await tenant((tx) => tx.update(businessProfiles).set({ phone: "+33 1 23 45 67 89", email: "contact@institut.example" }).where(eq(businessProfiles.organizationId, organizationId)));
    const staff = await addMember(organizationId, "STAFF");
    await expect(saveAutomation(staff.ctx, { type: "APPOINTMENT_CONFIRMATION", isEnabled: true, delays: [] }, meta)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(enable("APPOINTMENT_REMINDER", [])).rejects.toThrow(/au moins un envoi/);
    await enable("APPOINTMENT_REMINDER", [1440]);
    const overview = await tenant((tx) => getAutomationsOverview(tx, organizationId));
    expect(overview.automations.map(({ type, isEnabled, delays }) => [type, isEnabled, delays])).toContainEqual(["APPOINTMENT_REMINDER", true, [1440]]);
    expect(overview.automations[0]!.preview.subject).toContain("Institut Relance");
  });

  it("confirms, moves and cancels: one email each, and nothing about older bookings", async () => {
    const before = await addLead("Avant");
    await book(before.id, "10:00");
    await enable("APPOINTMENT_CONFIRMATION");
    const emma = await addLead("Emma");
    const { id } = await book(emma.id, "11:00");
    await Promise.all([runAutomations(organizationId), runAutomations(organizationId)]);
    await runAutomations(organizationId);
    expect(emailsTo(before.email)).toHaveLength(0);
    expect(emailsTo(emma.email)).toHaveLength(1);
    const email = lastEmailTo(emma.email)!;
    expect(email).toMatchObject({ replyTo: "contact@institut.example", from: expect.stringContaining("Institut Relance") });
    expect(email.subject).toContain("confirmé");
    expect(email.subject).not.toContain("Soin discret");
    expect(email.text).toContain("Soin discret");
    expect(email.headers).toBeUndefined();

    const moved = await moveAppointment(owner.ctx, { appointmentId: id, day: tuesday, time: "12:00" }, meta);
    await runAutomations(organizationId);
    expect(emailsTo(emma.email)).toHaveLength(2);
    expect(lastEmailTo(emma.email)!.subject).toContain("changé d'horaire");
    await setAppointmentOutcome(owner.ctx, { appointmentId: moved.id, outcome: "CANCELLED" }, meta);
    await runAutomations(organizationId);
    expect(emailsTo(emma.email)).toHaveLength(3);
    expect(lastEmailTo(emma.email)!.subject).toContain("annulé");
  });

  it("reminds once per delay, and stays silent for a cancelled visit", async () => {
    await enable("APPOINTMENT_REMINDER", [1440, 180]);
    const kept = await addLead("Garde");
    const dropped = await addLead("Annule");
    const { startsAt } = await book(kept.id, "15:00");
    const cancelled = await book(dropped.id, "15:30");
    await setAppointmentOutcome(owner.ctx, { appointmentId: cancelled.id, outcome: "CANCELLED" }, meta);
    const dayBefore = new Date(startsAt.getTime() - 24 * HOUR + 60_000);
    await runAutomations(organizationId, dayBefore);
    await runAutomations(organizationId, new Date(dayBefore.getTime() + HOUR));
    expect(emailsTo(kept.email)).toHaveLength(1);
    await runAutomations(organizationId, new Date(startsAt.getTime() - 2 * HOUR));
    expect(emailsTo(kept.email)).toHaveLength(2);
    expect(emailsTo(dropped.email)).toHaveLength(0);
  });

  it("invites back after a missed visit, credits the new booking and honours the unsubscribe link", async () => {
    await enable("NO_SHOW_RECOVERY", [60, 1440]);
    const lea = await addLead("Lea");
    const { id, startsAt } = await book(lea.id, "16:00");
    const missedAt = new Date(startsAt.getTime() + HOUR);
    await setAppointmentOutcome(owner.ctx, { appointmentId: id, outcome: "NO_SHOW" }, meta, missedAt);
    await runAutomations(organizationId, new Date(missedAt.getTime() + 2 * HOUR));
    expect(emailsTo(lea.email)).toHaveLength(1);
    const email = lastEmailTo(lea.email)!;
    expect(email.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");

    const token = linkFrom(email.text, "/desinscription").searchParams.get("token");
    expect(await findUnsubscribeTarget("nope")).toBeNull();
    expect(await findUnsubscribeTarget(token)).toMatchObject({ leadId: lea.id, alreadyDone: false, language: "fr" });
    await unsubscribe(token, "email_link");
    expect(await unsubscribe(token, "email_link")).toMatchObject({ alreadyDone: true });
    await runAutomations(organizationId, new Date(missedAt.getTime() + 25 * HOUR));
    expect(emailsTo(lea.email)).toHaveLength(1);
  });

  it("follows up a silent prospect who agreed, and stops when she answers", async () => {
    await enable("LEAD_RECOVERY", [120, 1440, 4320]);
    const now = noon(1);
    const talk = async (firstName: string, consent: "GRANTED" | "UNKNOWN") => {
      const person = await addLead(firstName, { marketingConsent: consent });
      const conversationId = await tenant(async (tx) => {
        const [row] = await tx
          .insert(conversations)
          .values({ organizationId, leadId: person.id, channel: "WEBSITE", lastInboundAt: new Date(now.getTime() - 3 * HOUR), lastOutboundAt: new Date(now.getTime() - 2.5 * HOUR), lastMessageAt: new Date(now.getTime() - 2.5 * HOUR) })
          .returning({ id: conversations.id });
        return row!.id;
      });
      return { ...person, conversationId };
    };
    const yes = await talk("Oui", "GRANTED");
    const unknown = await talk("Inconnue", "UNKNOWN");
    await runAutomations(organizationId, now);
    expect(emailsTo(yes.email)).toHaveLength(1);
    expect(emailsTo(unknown.email)).toHaveLength(0);
    const notes = await tenant((tx) => tx.select().from(messages).where(eq(messages.conversationId, yes.conversationId)));
    expect(notes.map((note) => note.body)).toEqual(["Email envoyé : relance d'une demande."]);

    await tenant((tx) => tx.update(conversations).set({ lastInboundAt: new Date(now.getTime() + HOUR) }).where(eq(conversations.id, yes.conversationId)));
    await runAutomations(organizationId, new Date(now.getTime() + DAY));
    expect(emailsTo(yes.email)).toHaveLength(1);
  });

  it("follows up by hand once a day, with a reason when it cannot", async () => {
    const yes = await addLead("Main", { marketingConsent: "GRANTED" });
    const no = await addLead("Sans", { email: null });
    const refused = await addLead("Refus", { marketingConsent: "DENIED" });
    await followUpNow(owner.ctx, yes.id);
    await runAutomations(organizationId);
    expect(emailsTo(yes.email)).toHaveLength(1);
    await expect(followUpNow(owner.ctx, yes.id)).rejects.toThrow(/déjà été relancée/);
    await expect(followUpNow(owner.ctx, no.id)).rejects.toThrow(/adresse email/);
    await expect(followUpNow(owner.ctx, refused.id)).rejects.toThrow(/ne souhaite plus/);
  });

  it("retries a failed delivery, then gives up", async () => {
    await enable("APPOINTMENT_CONFIRMATION");
    const nina = await addLead("Nina");
    await book(nina.id, "17:00");
    mailbox.failNext = true;
    await runAutomations(organizationId);
    expect(emailsTo(nina.email)).toHaveLength(0);
    await runAutomations(organizationId, new Date(Date.now() + HOUR));
    expect(emailsTo(nina.email)).toHaveLength(1);
  });

  describe("campaigns", () => {
    const input = (values: Record<string, string> = {}) =>
      campaignSchema.parse({ name: "Printemps", segment: "lost", days: "90", subject: "Des nouvelles, {prenom}", message: "Bonjour {prenom},\n\nNous serions heureux de vous revoir.", ...values });
    const client = (firstName: string, values: Partial<typeof leads.$inferInsert> = {}) =>
      addLead(firstName, { isExistingClient: true, visitCount: 3, lastAppointmentAt: new Date(Date.now() - 200 * DAY), status: "COMPLETED", marketingConsent: "GRANTED", ...values });
    const recipients = (id: string) => tenant((tx) => tx.select().from(campaignRecipients).where(eq(campaignRecipients.campaignId, id)));

    it("writes once to the people counted, and to nobody else", async () => {
      const ana = await client("Ana");
      const silent = await client("Muette", { marketingConsent: "UNKNOWN" });
      const out = await client("Partie", { optedOutAt: new Date() });
      const recent = await client("Recente", { lastAppointmentAt: new Date(Date.now() - 10 * DAY) });
      const audience = await tenant((tx) => getCampaignAudience(tx, organizationId, 90));
      expect(audience.lost).toEqual({ consenting: 1, withClients: 2 });

      const launches = await Promise.allSettled([launchCampaign(owner.ctx, input(), meta), launchCampaign(owner.ctx, input(), meta)]);
      const done = launches.filter((launch) => launch.status === "fulfilled");
      expect(done).toHaveLength(1);
      const { id } = done[0]!.value;
      await runAutomations(organizationId, noon(1));
      expect(emailsTo(ana.email)).toHaveLength(1);
      expect(lastEmailTo(ana.email)).toMatchObject({ subject: "Des nouvelles, Ana" });
      for (const other of [silent, out, recent]) expect(emailsTo(other.email)).toHaveLength(0);
      const [campaign] = await tenant((tx) => tx.select().from(campaigns).where(eq(campaigns.id, id)));
      expect(campaign!.status).toBe("COMPLETED");
      expect(await tenant((tx) => tx.select().from(notifications).where(and(eq(notifications.type, "CAMPAIGN_COMPLETED"), eq(notifications.entityId, id))))).not.toHaveLength(0);

      // She books after the email: the campaign gets the credit.
      const sentAt = noon(1);
      const { id: appointmentId } = await book(ana.id, "18:00");
      await tenant((tx) => tx.update(appointments).set({ createdAt: new Date(sentAt.getTime() + HOUR) }).where(eq(appointments.id, appointmentId)));
      await runAutomations(organizationId, new Date(sentAt.getTime() + 2 * HOUR));
      expect(await recipients(id)).toMatchObject([{ status: "BOOKED", bookedAppointmentId: appointmentId }]);
      const [credit] = await tenant((tx) => tx.select().from(revenueAttributions).where(eq(revenueAttributions.appointmentId, appointmentId)));
      expect(credit).toMatchObject({ attributionType: "CLIENT_REACTIVATED", amountCents: 9000 });
    });

    it("stops what has not left and puts people back where they were", async () => {
      const rita = await client("Rita");
      const { id } = await launchCampaign(owner.ctx, input(), meta);
      expect((await tenant((tx) => tx.select().from(leads).where(eq(leads.id, rita.id))))[0]!.status).toBe("REACTIVATION");
      expect(await stopCampaign(owner.ctx, id, meta)).toBe(1);
      await runAutomations(organizationId, noon(2));
      expect(emailsTo(rita.email)).toHaveLength(0);
      expect((await tenant((tx) => tx.select().from(leads).where(eq(leads.id, rita.id))))[0]!.status).toBe("COMPLETED");
      expect(await recipients(id)).toMatchObject([{ status: "SKIPPED" }]);
      await expect(stopCampaign(owner.ctx, id, meta)).rejects.toThrow(/déjà terminée/);
      const staff = await addMember(organizationId, "STAFF");
      await expect(launchCampaign(staff.ctx, input(), meta)).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });

  it("never sends a real email from a demonstration, and leaves demos out of the general pass", async () => {
    const demo = await createEstablishment("Démo");
    await withTenant(demo.organizationId, (tx) => tx.update(organizations).set({ isDemo: true }).where(eq(organizations.id, demo.organizationId)));
    demo.ctx.organization.isDemo = true;
    const email = uniqueEmail("fictive");
    const [lead] = await withTenant(demo.organizationId, (tx) =>
      tx.insert(leads).values({ organizationId: demo.organizationId, firstName: "Fictive", email, source: "MANUAL", marketingConsent: "GRANTED" }).returning({ id: leads.id }),
    );
    await followUpNow(demo.ctx, lead!.id);
    await runAllAutomations(new Date(), 5_000);
    const queue = () => withTenant(demo.organizationId, (tx) => tx.select().from(followups).where(like(followups.dedupeKey, "manual:%")));
    expect(await queue()).toMatchObject([{ status: "SCHEDULED" }]);
    await runAutomations(demo.organizationId);
    expect(await queue()).toMatchObject([{ status: "SENT" }]);
    expect(emailsTo(email)).toHaveLength(0);
  });
});
