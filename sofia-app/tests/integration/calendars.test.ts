import { and, desc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/calendar/[token]/route";
import { addIsoDays, isoWeekStart } from "@/lib/appointments";
import { isoDayInZone } from "@/lib/knowledge-dates";
import { handleInboundMessage } from "@/server/ai/orchestrator";
import type { SofiaTurn } from "@/server/ai/reply";
import { runAllAutomations, runAutomations } from "@/server/automations/engine";
import { CalendarError } from "@/server/calendars/errors";
import { setCalendarFetcherForTesting } from "@/server/calendars/fetch";
import { sendCalendarInvites } from "@/server/calendars/outgoing";
import { withTenant } from "@/server/db/context";
import { appointments, auditLogs, businessHours, calendarBusy, calendarFeeds, calendarInvites, calendarLinks, conversations, leads, messages, notifications, organizations, practitioners, revenueAttributions, services, users } from "@/server/db/schema";
import { createAppointment, getFreeSlots, moveAppointment, setAppointmentOutcome } from "@/server/services/appointments";
import { getOutgoingCalendar, linkCalendar, listLinkedCalendars, recheckCalendars, setCalendarFeed, setCalendarInvites, unlinkCalendar } from "@/server/services/calendars";

import { addMember, createEstablishment, mailbox, meta, tenantContextFor } from "./helpers";
import { PreparedProvider } from "./prepared-provider";

const DAY = 24 * 3600 * 1000;
const MINUTE = 60_000;
// A Tuesday at least a week ahead: open 10:00 to 13:00.
const tuesday = addIsoDays(isoWeekStart(isoDayInZone(new Date(Date.now() + 14 * DAY), "Europe/Paris")), 1);
const compact = tuesday.replaceAll("-", "");
const ADDRESS = "https://calendar.google.com/calendar/ical/institut/private-secret0123/basic.ics";

const file = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR", ""].join("\r\n");
/** "1000" to "1100", the establishment's time. */
const event = (from: string, to: string, uid = `${from}@google.com`) =>
  ["BEGIN:VEVENT", `UID:${uid}`, `DTSTART;TZID=Europe/Paris:${compact}T${from}00`, `DTEND;TZID=Europe/Paris:${compact}T${to}00`, "SUMMARY:Mme Secret - injections", "END:VEVENT"].join("\r\n");

describe("linked agendas", () => {
  let owner: Awaited<ReturnType<typeof createEstablishment>>;
  let organizationId: string;
  let serviceId: string;
  let ana: string;
  let bea: string;
  /** What each agenda answers right now: a file, or a failure. */
  const agendas = new Map<string, string | CalendarError>();
  const opened: string[] = [];
  let contacts = 0;
  /** One number per customer, all starting the same way. */
  const phone = () => `+336399801${String((contacts += 1)).padStart(2, "0")}`;

  const inTenant = <T>(work: Parameters<typeof withTenant<T>>[1]) => withTenant(organizationId, work);
  const slots = (practitionerId: string | null = null) => getFreeSlots(owner.ctx, { serviceId, practitionerId, day: tuesday, excludeId: null });
  const link = (practitionerId: string | null = null, address = ADDRESS) => linkCalendar(owner.ctx, { software: "google", address, practitionerId }, meta);
  const change = (content: string | CalendarError, address = ADDRESS) => agendas.set(address, content);
  /** As if the last reading were older. */
  const age = (minutes: number) =>
    inTenant(async (tx) => {
      await tx
        .update(calendarLinks)
        .set({ readAt: new Date(Date.now() - minutes * MINUTE), lastErrorAt: null })
        .where(eq(calendarLinks.organizationId, organizationId));
    });
  const book = async (time: string, practitionerId: string | null = null, firstName = "Léa") => {
    const [lead] = await inTenant((tx) => tx.insert(leads).values({ organizationId, firstName, lastName: "Martin", phone: phone(), source: "MANUAL" }).returning({ id: leads.id }));
    return createAppointment(owner.ctx, { leadId: lead!.id, serviceId, practitionerId, day: tuesday, time, notes: "Allergie au latex" }, meta);
  };

  beforeAll(async () => {
    owner = await createEstablishment("Institut Relié");
    organizationId = owner.organizationId;
    await inTenant(async (tx) => {
      await tx.delete(businessHours).where(eq(businessHours.organizationId, organizationId));
      await tx.insert(businessHours).values({ organizationId, dayOfWeek: 2, opensAt: "10:00", closesAt: "13:00" });
      const [service] = await tx.insert(services).values({ organizationId, name: "Soin relié", slug: "soin-relie", priceCents: 9000, durationMinutes: 60 }).returning({ id: services.id });
      serviceId = service!.id;
      const team = await tx
        .insert(practitioners)
        .values([
          { organizationId, name: "Ana" },
          { organizationId, name: "Béa" },
        ])
        .returning({ id: practitioners.id, name: practitioners.name });
      ana = team.find((person) => person.name === "Ana")!.id;
      bea = team.find((person) => person.name === "Béa")!.id;
      await tx.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, owner.userId));
      await tx.update(organizations).set({ sofiaStatus: "ACTIVE" }).where(eq(organizations.id, organizationId));
    });
    owner.ctx = await tenantContextFor(owner.userId, organizationId);
    setCalendarFetcherForTesting(async (address) => {
      opened.push(address);
      const content = agendas.get(address) ?? new CalendarError("not_found");
      if (content instanceof CalendarError) throw content;
      return content;
    });
  });
  afterAll(() => setCalendarFetcherForTesting(undefined));

  beforeEach(async () => {
    agendas.clear();
    opened.length = 0;
    mailbox.sent.length = 0;
    change(file(event("1000", "1100")));
    await inTenant(async (tx) => {
      await tx.delete(calendarLinks).where(eq(calendarLinks.organizationId, organizationId));
      await tx.delete(calendarFeeds).where(eq(calendarFeeds.organizationId, organizationId));
      await tx.delete(calendarInvites).where(eq(calendarInvites.organizationId, organizationId));
      await tx.delete(notifications).where(eq(notifications.organizationId, organizationId));
      await tx.delete(revenueAttributions).where(eq(revenueAttributions.organizationId, organizationId));
      await tx.delete(appointments).where(eq(appointments.organizationId, organizationId));
    });
  });

  describe("reading them", () => {
    it("takes the hours of a colleague's agenda away from her only", async () => {
      expect(await slots()).toEqual(["10:00", "10:30", "11:00", "11:30", "12:00"]);
      await expect(link(ana)).resolves.toEqual({ label: "Google Agenda · Ana", upcoming: 1 });
      expect(await slots(ana)).toEqual(["11:00", "11:30", "12:00"]);
      expect(await slots(bea)).toHaveLength(5);
      // Someone else is free: the establishment stays open.
      expect(await slots()).toHaveLength(5);
      await expect(book("10:00", ana)).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("closes the day when the shared agenda says so", async () => {
      change(file(["BEGIN:VEVENT", "UID:ferie", `DTSTART;VALUE=DATE:${compact}`, `DTEND;VALUE=DATE:${addIsoDays(tuesday, 1).replaceAll("-", "")}`, "END:VEVENT"].join("\r\n")));
      await link();
      expect(await slots()).toEqual([]);
    });

    it("keeps hours only: no title, and never the address in clear", async () => {
      await link();
      const [row] = await inTenant((tx) => tx.select().from(calendarLinks));
      const busy = await inTenant((tx) => tx.select().from(calendarBusy));
      const audit = await inTenant((tx) => tx.select().from(auditLogs).where(and(eq(auditLogs.organizationId, organizationId), eq(auditLogs.action, "calendar.linked"))));
      const listed = await inTenant((tx) => listLinkedCalendars(tx, organizationId));
      const everything = JSON.stringify([row, busy, audit, listed]);
      expect(everything).not.toContain("Secret");
      expect(everything).not.toContain("secret0123");
      expect(listed[0]).toMatchObject({ host: "calendar.google.com", problem: null, practitionerName: null });
    });

    it("sees an hour taken a moment ago, right before booking", async () => {
      change(file());
      await link(ana);
      expect(await slots(ana)).toContain("12:00");
      change(file(event("1200", "1300")));
      await age(1);
      // Still fresh enough to look at, not to book.
      expect(await slots(ana)).toContain("12:00");
      await expect(book("12:00", ana)).rejects.toMatchObject({ code: "CONFLICT" });
      expect(await slots(ana)).not.toContain("12:00");
    });

    it("refuses a link that does not work, and keeps nothing of it", async () => {
      change("<!doctype html><title>Connexion</title>");
      await expect(link()).rejects.toMatchObject({ code: "VALIDATION", message: expect.stringContaining("pas un agenda") });
      await expect(link(null, "https://localhost/agenda.ics")).rejects.toMatchObject({ code: "VALIDATION" });
      expect(opened).toEqual([ADDRESS]);
      await expect(link(null, "https://calendar.google.com/calendar/ical/institut%40example.com/public/basic.ics")).rejects.toMatchObject({ message: expect.stringContaining("Adresse secrète au format iCal") });
      change(file());
      await link();
      await expect(link(ana)).rejects.toMatchObject({ code: "CONFLICT", message: "Cet agenda est déjà relié." });
      expect(await inTenant((tx) => tx.select().from(calendarLinks))).toHaveLength(1);
    });

    it("is for managers, and forgotten once removed", async () => {
      const staff = await addMember(organizationId, "STAFF");
      await expect(linkCalendar(staff.ctx, { software: "google", address: ADDRESS, practitionerId: null }, meta)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await link(ana);
      const [row] = await inTenant((tx) => listLinkedCalendars(tx, organizationId));
      const other = await createEstablishment("Institut Voisin");
      await unlinkCalendar(other.ctx, row!.id, meta);
      expect(await slots(ana)).toHaveLength(3);
      await unlinkCalendar(owner.ctx, row!.id, meta);
      expect(await slots(ana)).toHaveLength(5);
      expect(await inTenant((tx) => tx.select().from(calendarBusy))).toEqual([]);
    });

    it("refuses another establishment's colleague", async () => {
      const other = await createEstablishment("Institut Ailleurs");
      const [stranger] = await withTenant(other.organizationId, (tx) => tx.insert(practitioners).values({ organizationId: other.organizationId, name: "Zoé" }).returning({ id: practitioners.id }));
      await expect(link(stranger!.id)).rejects.toMatchObject({ code: "VALIDATION" });
    });
  });

  describe("an agenda that stops answering", () => {
    const talk = async (action: SofiaTurn["action"], lookup: unknown = null) => {
      const { conversationId, leadId } = await inTenant(async (tx) => {
        const [lead] = await tx.insert(leads).values({ organizationId, phone: phone(), source: "WEBSITE", channel: "WEBSITE" }).returning({ id: leads.id });
        const [conversation] = await tx.insert(conversations).values({ organizationId, leadId: lead!.id, channel: "WEBSITE", lastMessageAt: new Date(), lastInboundAt: new Date() }).returning({ id: conversations.id });
        await tx.insert(messages).values({ organizationId, conversationId: conversation!.id, direction: "INBOUND", authorType: "CONTACT", body: "Mardi 11 h ?", status: "RECEIVED" });
        return { conversationId: conversation!.id, leadId: lead!.id };
      });
      const provider = new PreparedProvider({ action }, lookup);
      await handleInboundMessage(organizationId, conversationId, { provider });
      return inTenant(async (tx) => ({
        toolAnswer: provider.toolAnswers[0],
        booked: await tx.select().from(appointments).where(eq(appointments.leadId, leadId)),
        conversation: (await tx.select().from(conversations).where(eq(conversations.id, conversationId)))[0]!,
        reply: (await tx.select().from(messages).where(and(eq(messages.conversationId, conversationId), eq(messages.authorType, "AI"))).orderBy(desc(messages.createdAt)).limit(1))[0]!.body,
      }));
    };
    const booking = { type: "booking", serviceSlug: "soin-relie", day: tuesday, time: "11:00", isNewClient: true, firstName: "Léa", lastName: "Martin", email: null, phone: null, notes: null } as const;
    const lookup = { serviceSlug: "soin-relie", from: tuesday, to: tuesday, period: "any" };

    it("books when it answers", async () => {
      await link();
      const { booked, reply } = await talk(booking);
      expect(booked).toHaveLength(1);
      expect(reply).toContain("C'est réservé");
    });

    it("is never taken for a free one: the team decides, and is told once", async () => {
      await link();
      change(new CalendarError("unreachable"));
      await age(10);
      const first = await talk(booking, lookup);
      expect(first.toolAnswer).toContain("illisible");
      expect(first.booked).toEqual([]);
      expect(first.reply).toContain("Je transmets votre demande à l'équipe");
      expect(first.conversation.humanRequestedAt).not.toBeNull();
      await talk(booking);

      const alerts = await inTenant((tx) => tx.select().from(notifications).where(and(eq(notifications.organizationId, organizationId), eq(notifications.type, "INTEGRATION_ERROR"))));
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toMatchObject({ title: "SOFIA ne peut plus lire l'agenda « Google Agenda »", linkUrl: "/settings/calendars" });
      const [listed] = await inTenant((tx) => listLinkedCalendars(tx, organizationId));
      expect(listed!.problem).toContain("ne répond pas");

      // Back again: she books alone.
      change(file());
      await expect(recheckCalendars(owner.ctx)).resolves.toEqual({ linked: 1, unreadable: [] });
      expect((await talk(booking)).booked).toHaveLength(1);
    });

    it("still counts the hours it last gave, for the team", async () => {
      await link(ana);
      change(new CalendarError("unreachable"));
      await age(60);
      expect(await slots(ana)).toEqual(["11:00", "11:30", "12:00"]);
      await expect(book("12:00", ana)).resolves.toMatchObject({ id: expect.any(String) });
    });

    it("forgives a hiccup", async () => {
      await link();
      change(new CalendarError("unreachable"));
      await age(3);
      expect((await talk(booking)).booked).toHaveLength(1);
    });
  });

  describe("sending them the appointments", () => {
    const feedOf = async () => (await inTenant((tx) => getOutgoingCalendar(tx, owner.ctx))).feedUrl;
    const fetchFeed = (url: string) => {
      const token = new URL(url).pathname.split("/").at(-1)!;
      return GET(new Request(url) as never, { params: Promise.resolve({ token }) } as never);
    };
    const invitations = () => mailbox.sent.filter((message) => message.template === "calendar_invitation");
    const field = (content: string, name: string) => new RegExp(`^${name}[^:]*:(.*)$`, "m").exec(content.replace(/\r\n /g, "").replaceAll("\r", ""))?.[1];

    it("serves a secret address with nothing medical, and forgets the previous one", async () => {
      expect(await feedOf()).toBeNull();
      await setCalendarFeed(owner.ctx, true, meta);
      const url = (await feedOf())!;
      const { id } = await book("10:00", ana);
      const answer = await fetchFeed(url);
      expect(answer.status).toBe(200);
      expect(answer.headers.get("content-type")).toContain("text/calendar");
      expect(answer.headers.get("cache-control")).toContain("no-store");
      const content = await answer.text();
      expect(content).toContain(`UID:${id}@agenda.sofia`);
      expect(content).toContain("SUMMARY:Soin relié · Léa M.");
      for (const secret of ["Martin", "latex", "6399801", "6 39 98"]) expect(content).not.toContain(secret);
      const [row] = await inTenant((tx) => tx.select().from(calendarFeeds));
      expect(row!.lastFetchedAt).not.toBeNull();
      expect(JSON.stringify(row)).not.toContain(new URL(url).pathname.split("/").at(-1)!.replace(".ics", ""));

      await setCalendarFeed(owner.ctx, true, meta);
      expect((await fetchFeed(url)).status).toBe(404);
      const next = (await feedOf())!;
      expect((await fetchFeed(next)).status).toBe(200);
      await setCalendarFeed(owner.ctx, false, meta);
      expect((await fetchFeed(next)).status).toBe(404);
      expect((await fetchFeed("http://localhost:3000/api/calendar/x.ics")).status).toBe(404);
    });

    it("gives each person her own hours", async () => {
      await setCalendarFeed(owner.ctx, true, meta);
      const url = (await feedOf())!;
      const [hers, others] = [await book("10:00", ana), await book("10:00", bea, "Inès")];
      const content = await (await fetchFeed(url.replace(/\.ics$/, `.${ana}.ics`))).text();
      expect(content).toContain(hers.id);
      expect(content).not.toContain(others.id);
      const everyone = await (await fetchFeed(url)).text();
      expect(everyone).toContain(hers.id);
      expect(everyone).toContain(others.id);
      // Someone else's practitioner, or anything else: nothing more than what the address allows.
      expect((await fetchFeed(url.replace(/\.ics$/, ".tout.ics"))).status).toBe(404);
    });

    it("moves an appointment that another agenda gives back under its own name", async () => {
      const { id } = await book("10:00", ana);
      change(file(event("1000", "1100", "copie@fresha.com")));
      await link(ana);
      await expect(moveAppointment(owner.ctx, { appointmentId: id, day: tuesday, time: "10:30" }, meta)).resolves.toMatchObject({ id: expect.any(String) });
      // Its old hour stays closed until that agenda catches up.
      expect(await slots(ana)).not.toContain("10:00");
    });

    it("does not count its own appointments twice when the other agenda shows them", async () => {
      const { id } = await book("10:00", ana);
      change(file(event("1000", "1100", `${id}@agenda.sofia`)));
      await link(bea);
      // Ana is taken by the appointment; Béa's copy of it is not another one.
      expect(await slots(bea)).toHaveLength(5);
      // Moved by hand in the other agenda: a real event again.
      change(file(event("1100", "1200", `${id}@agenda.sofia`)));
      await age(5);
      expect(await slots(bea)).toEqual(["10:00", "12:00"]);
    });

    it("invites the chosen person, then follows the move and the cancellation", async () => {
      await book("12:00", bea, "Avant");
      await expect(setCalendarInvites(owner.ctx, owner.userId, meta)).resolves.toBe(owner.email);
      const { id } = await book("10:00", ana);
      await runAutomations(organizationId);
      expect(invitations()).toHaveLength(1);
      const [invited] = invitations();
      expect(invited).toMatchObject({ to: owner.email, calendar: { method: "REQUEST" } });
      // Her "Oui" goes to the agency's mailbox: the sending address accepts no mail.
      expect(invited!.calendar!.content.replace(/\r\n /g, "")).toMatch(/ORGANIZER;CN="[^"]*":mailto:contact\.botflow@gmail\.com\r\n/);
      expect(invited!.subject).toContain("Nouveau rendez-vous : Soin relié · Léa Martin");
      expect(field(invited!.calendar!.content, "UID")).toBe(`${id}@agenda.sofia`);
      expect(field(invited!.calendar!.content, "STATUS")).toBe("CONFIRMED");
      expect(JSON.stringify(invited)).not.toContain("latex");

      // Nothing new: nothing sent.
      await sendCalendarInvites(organizationId);
      expect(invitations()).toHaveLength(1);

      const moved = await moveAppointment(owner.ctx, { appointmentId: id, day: tuesday, time: "11:30" }, meta);
      await sendCalendarInvites(organizationId);
      expect(invitations()).toHaveLength(2);
      const change = invitations()[1]!;
      expect(change.subject).toContain("Rendez-vous modifié");
      expect(field(change.calendar!.content, "UID")).toBe(`${id}@agenda.sofia`);
      expect(Number(field(change.calendar!.content, "SEQUENCE"))).toBeGreaterThan(Number(field(invited!.calendar!.content, "SEQUENCE")));
      expect(field(change.calendar!.content, "DTSTART")).not.toBe(field(invited!.calendar!.content, "DTSTART"));

      await setAppointmentOutcome(owner.ctx, { appointmentId: moved.id, outcome: "CANCELLED" }, meta);
      await sendCalendarInvites(organizationId);
      expect(invitations()).toHaveLength(3);
      expect(invitations()[2]).toMatchObject({ calendar: { method: "CANCEL" } });
      expect(field(invitations()[2]!.calendar!.content, "UID")).toBe(`${id}@agenda.sofia`);
      await sendCalendarInvites(organizationId);
      expect(invitations()).toHaveLength(3);
    });

    it("does not send again what another pass delivers in the meantime", async () => {
      await setCalendarInvites(owner.ctx, owner.userId, meta);
      await book("10:00");
      mailbox.failNext = true;
      await sendCalendarInvites(organizationId);
      const ours = eq(calendarInvites.organizationId, organizationId);
      let late: Promise<number> | undefined;
      await withTenant(organizationId, async (tx) => {
        await tx.select().from(calendarInvites).where(ours).for("update");
        late = sendCalendarInvites(organizationId);
        // It has read that nothing was sent, and now waits for the row this pass holds.
        await vi.waitFor(async () => {
          const waiting = await tx.execute(sql`select 1 from pg_locks where not granted and locktype = 'transactionid'`);
          expect(waiting.rows.length).toBeGreaterThan(0);
        });
        await tx.update(calendarInvites).set({ sentState: sql`${calendarInvites.pendingState}`, pendingState: null, claimedAt: null }).where(ours);
      });
      await expect(late).resolves.toBe(0);
      expect(invitations()).toHaveLength(0);
    });

    it("tries again after a failure, and never sends twice at once", async () => {
      await setCalendarInvites(owner.ctx, owner.userId, meta);
      await book("10:00");
      mailbox.failNext = true;
      await expect(sendCalendarInvites(organizationId)).resolves.toBe(0);
      expect(invitations()).toHaveLength(0);
      await Promise.all([sendCalendarInvites(organizationId), sendCalendarInvites(organizationId), sendCalendarInvites(organizationId)]);
      expect(invitations()).toHaveLength(1);
    });

    it("runs with the daily pass even when no automation is on", async () => {
      await setCalendarInvites(owner.ctx, owner.userId, meta);
      await book("10:00");
      await runAllAutomations();
      expect(invitations()).toHaveLength(1);
    });

    it("only writes to confirmed members of the team", async () => {
      const staff = await addMember(organizationId, "STAFF");
      await expect(setCalendarInvites(staff.ctx, staff.userId, meta)).rejects.toMatchObject({ code: "FORBIDDEN" });
      const other = await createEstablishment("Institut Curieux");
      await expect(setCalendarInvites(owner.ctx, other.userId, meta)).rejects.toMatchObject({ code: "VALIDATION" });
      await inTenant((tx) => tx.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, staff.userId)));
      await expect(setCalendarInvites(owner.ctx, staff.userId, meta)).rejects.toMatchObject({ code: "VALIDATION" });
      // Whoever is not a manager never sees the secret address.
      await setCalendarFeed(owner.ctx, true, meta);
      await expect(inTenant((tx) => getOutgoingCalendar(tx, staff.ctx))).resolves.toMatchObject({ feedUrl: null });
    });

    it("sends nothing from a demonstration", async () => {
      await setCalendarInvites(owner.ctx, owner.userId, meta);
      await book("10:00");
      await inTenant((tx) => tx.update(organizations).set({ isDemo: true }).where(eq(organizations.id, organizationId)));
      try {
        await expect(sendCalendarInvites(organizationId)).resolves.toBe(0);
        const demo = await tenantContextFor(owner.userId, organizationId);
        await expect(linkCalendar(demo, { software: "google", address: ADDRESS, practitionerId: null }, meta)).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(setCalendarFeed(demo, true, meta)).rejects.toMatchObject({ code: "CONFLICT" });
        expect(opened).toEqual([]);
      } finally {
        await inTenant((tx) => tx.update(organizations).set({ isDemo: false }).where(eq(organizations.id, organizationId)));
      }
      expect(invitations()).toHaveLength(0);
    });
  });
});
