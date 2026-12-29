import "server-only";

import { and, asc, eq, gt, gte, inArray, lte } from "drizzle-orm";

import { addIsoDays, DEFAULT_DURATION_MINUTES, findOpenDays, parseIsoDay, type DayPeriod, type OpenDay, type OpenDays } from "@/lib/appointments";
import { leadDisplayName } from "@/lib/crm";
import { formatDateTime } from "@/lib/format";
import { isoDayInZone } from "@/lib/knowledge-dates";
import { zonedTimeToUtc } from "@/lib/timezone";
import { loadAutomationSettings } from "@/server/automations/engine";
import { FRESH_FOR, refreshCalendars } from "@/server/calendars/sync";
import { withTenant, type Transaction } from "@/server/db/context";
import { appointments, businessClosures, businessHours, leads, revenueAttributions, services } from "@/server/db/schema";
import { recordAudit, recordEvent } from "@/server/observability/audit";

import { findSlot, loadBusy, loadTeam, lockAgenda, moveLead } from "./appointments";
import { notify } from "./notifications";

/*
 * Appointments SOFIA books herself, in conversation, without the team
 * confirming. She reads the same agenda and obeys the same rules as the team
 * (opening hours, closures, who is free), plus three of her own: a little
 * notice, a horizon, and a cap per contact. The slot is checked again, under
 * the agenda's lock, in the transaction that writes the appointment and her
 * answer: a customer never reads "c'est réservé" for a slot that is not hers.
 *
 * When the establishment has linked its other agendas, they are read again
 * before she looks and before she books. If one does not answer, she stops
 * booking and the team decides: an unreadable agenda is never a free one.
 */

const MINUTE = 60_000;
/** The team must have time to see it: nothing sooner than this. */
export const SOFIA_NOTICE_MINUTES = 120;
export const SOFIA_HORIZON_DAYS = 90;
/** Appointments ahead for one contact; beyond, a person of the team decides. */
export const SOFIA_MAX_UPCOMING = 3;

export interface AgendaOrganization {
  id: string;
  timezone: string;
}

export interface SlotQuery {
  serviceSlug: string;
  /** "YYYY-MM-DD", both included. */
  from: string;
  to: string;
  period: DayPeriod;
}

/** What SOFIA may look up in the agenda: free starts only, never who else is coming. NULL: a linked agenda cannot be read. */
export type AgendaReader = (query: SlotQuery) => Promise<OpenDays | null>;

export const earliestStart = (now: Date) => new Date(now.getTime() + SOFIA_NOTICE_MINUTES * MINUTE);

async function loadBookableService(tx: Transaction, organizationId: string, slug: string) {
  const [service] = await tx
    .select({ id: services.id, name: services.name, priceCents: services.priceCents, durationMinutes: services.durationMinutes })
    .from(services)
    .where(and(eq(services.organizationId, organizationId), eq(services.slug, slug), eq(services.isActive, true)))
    .limit(1);
  return service ? { ...service, durationMinutes: service.durationMinutes ?? DEFAULT_DURATION_MINUTES } : null;
}

type BookableService = NonNullable<Awaited<ReturnType<typeof loadBookableService>>>;

async function readOpenDays(tx: Transaction, organization: AgendaOrganization, service: BookableService, query: Omit<SlotQuery, "serviceSlug">, now: Date): Promise<OpenDays> {
  const today = isoDayInZone(now, organization.timezone);
  const horizon = addIsoDays(today, SOFIA_HORIZON_DAYS);
  const from = query.from < today ? today : query.from;
  if (from > horizon) return { days: [], more: false, next: [] };
  const range = {
    from: zonedTimeToUtc(parseIsoDay(from)!, organization.timezone),
    to: zonedTimeToUtc(parseIsoDay(addIsoDays(horizon, 1))!, organization.timezone),
  };
  const hours = await tx
    .select({ dayOfWeek: businessHours.dayOfWeek, opensAt: businessHours.opensAt, closesAt: businessHours.closesAt })
    .from(businessHours)
    .where(eq(businessHours.organizationId, organization.id));
  const closures = await tx
    .select({ startsOn: businessClosures.startsOn, endsOn: businessClosures.endsOn })
    .from(businessClosures)
    .where(and(eq(businessClosures.organizationId, organization.id), lte(businessClosures.startsOn, horizon), gte(businessClosures.endsOn, from)));
  return findOpenDays({
    from,
    to: query.to < from ? from : query.to,
    horizon,
    period: query.period,
    timeZone: organization.timezone,
    hours,
    closures,
    durationMinutes: service.durationMinutes,
    availability: await loadTeam(tx, organization.id, service.id),
    busy: await loadBusy(tx, organization.id, range, null),
    earliest: earliestStart(now),
  });
}

/** The establishment's agendas, each look its own short transaction. */
export function databaseAgenda(organization: AgendaOrganization, now: Date): AgendaReader {
  return async (query) => {
    const { unreadable } = await refreshCalendars(organization.id, FRESH_FOR.look);
    if (unreadable.length > 0) return null;
    return withTenant(organization.id, async (tx) => {
      const service = await loadBookableService(tx, organization.id, query.serviceSlug);
      return service ? readOpenDays(tx, organization, service, query, now) : { days: [], more: false, next: [] };
    });
  };
}

/** Right before booking, outside the transaction that writes: false when a linked agenda cannot vouch for the slot. */
export async function agendasAnswer(organizationId: string): Promise<boolean> {
  return (await refreshCalendars(organizationId, FRESH_FOR.book)).unreadable.length === 0;
}

export interface UpcomingAppointment {
  serviceName: string | null;
  startsAt: Date;
}

export async function listUpcomingAppointments(tx: Transaction, organizationId: string, leadId: string, now: Date) {
  return tx
    .select({ id: appointments.id, serviceId: appointments.serviceId, serviceName: services.name, startsAt: appointments.startsAt })
    .from(appointments)
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        eq(appointments.organizationId, organizationId),
        eq(appointments.leadId, leadId),
        inArray(appointments.status, ["PENDING", "CONFIRMED"]),
        gt(appointments.startsAt, now),
      ),
    )
    .orderBy(asc(appointments.startsAt));
}

export interface SofiaBooking {
  leadId: string;
  conversationId: string;
  serviceSlug: string;
  day: string;
  time: string;
  notes: string | null;
}

export type SofiaBookingResult =
  /** `emailConfirmation`: the establishment's confirmation email will really leave for this contact. */
  | { status: "booked"; appointmentId: string; emailConfirmation: boolean }
  | { status: "slot_unavailable"; days: OpenDay[] }
  /** A person of the team has to decide. */
  | { status: "refused"; reason: "too_many" | "service_unavailable" };

/** What to offer when a slot is not free: the wanted day first, then the next ones. */
async function alternatives(tx: Transaction, organization: AgendaOrganization, service: BookableService, day: string, now: Date) {
  const found = await readOpenDays(tx, organization, service, { from: day, to: addIsoDays(day, 6), period: "any" }, now);
  return (found.days.length > 0 ? found.days : found.next).slice(0, 2);
}

/** Whether a slot could be booked, without booking it (test console). */
export async function checkSofiaSlot(tx: Transaction, organization: AgendaOrganization, input: Pick<SofiaBooking, "serviceSlug" | "day" | "time">, now: Date) {
  const service = await loadBookableService(tx, organization.id, input.serviceSlug);
  if (!service) return { status: "refused" as const, reason: "service_unavailable" as const };
  const slot = await findSlot(tx, organization, { serviceId: service.id, durationMinutes: service.durationMinutes, practitionerId: null, day: input.day, time: input.time, excludeId: null }, earliestStart(now));
  if (slot) return { status: "free" as const };
  return { status: "slot_unavailable" as const, days: await alternatives(tx, organization, service, input.day, now) };
}

/** Books for a customer SOFIA is talking to. Same transaction as her answer. */
export async function bookForCustomer(
  tx: Transaction,
  organization: AgendaOrganization & { currency: string; isDemo: boolean },
  input: SofiaBooking,
  now: Date,
): Promise<SofiaBookingResult> {
  const organizationId = organization.id;
  await lockAgenda(tx, organizationId);
  const service = await loadBookableService(tx, organizationId, input.serviceSlug);
  if (!service) return { status: "refused", reason: "service_unavailable" };
  const [lead] = await tx
    .select({ firstName: leads.firstName, lastName: leads.lastName, phone: leads.phone, email: leads.email, instagramHandle: leads.instagramHandle })
    .from(leads)
    .where(and(eq(leads.organizationId, organizationId), eq(leads.id, input.leadId)))
    .limit(1);
  if (!lead) return { status: "refused", reason: "service_unavailable" };
  // A demo establishment never sends anything: nothing is promised there.
  const emailConfirmation = Boolean(lead.email) && !organization.isDemo && (await loadAutomationSettings(tx, organizationId)).APPOINTMENT_CONFIRMATION.isEnabled;

  const upcoming = await listUpcomingAppointments(tx, organizationId, input.leadId, now);
  const clock = input.time.split(":").map(Number) as [number, number];
  const wanted = zonedTimeToUtc({ ...parseIsoDay(input.day)!, hour: clock[0], minute: clock[1] }, organization.timezone);
  // Confirmed twice in the conversation ("oui, 14 h"): still one appointment.
  const same = upcoming.find((appointment) => appointment.serviceId === service.id && appointment.startsAt.getTime() === wanted.getTime());
  if (same) return { status: "booked", appointmentId: same.id, emailConfirmation };
  if (upcoming.length >= SOFIA_MAX_UPCOMING) return { status: "refused", reason: "too_many" };

  const slot = await findSlot(
    tx,
    organization,
    { serviceId: service.id, durationMinutes: service.durationMinutes, practitionerId: null, day: input.day, time: input.time, excludeId: null },
    earliestStart(now),
  );
  if (!slot) return { status: "slot_unavailable", days: await alternatives(tx, organization, service, input.day, now) };

  const [created] = await tx
    .insert(appointments)
    .values({
      organizationId,
      leadId: input.leadId,
      serviceId: service.id,
      practitionerId: slot.practitionerId,
      conversationId: input.conversationId,
      status: "CONFIRMED",
      source: "AI",
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      priceCents: service.priceCents,
      currency: organization.currency,
      notes: input.notes,
      confirmedAt: now,
      createdByType: "AI",
      createdAt: now,
    })
    .returning({ id: appointments.id });
  const id = created!.id;
  if (service.priceCents !== null) {
    await tx.insert(revenueAttributions).values({
      organizationId,
      leadId: input.leadId,
      appointmentId: id,
      attributionType: "APPOINTMENT_GENERATED",
      revenueSource: "AI_CONVERSATION",
      amountCents: service.priceCents,
      currency: organization.currency,
      attributedAt: now,
    });
  }
  await moveLead(tx, organizationId, null, input.leadId, "BOOKED", "Rendez-vous pris par SOFIA");
  await recordAudit(tx, {
    organizationId,
    actorType: "AI",
    action: "appointment.created",
    entityType: "appointment",
    entityId: id,
    metadata: { leadId: input.leadId, serviceId: service.id, startsAt: slot.startsAt.toISOString(), conversationId: input.conversationId },
  });
  await recordEvent(tx, { organizationId, type: "APPOINTMENT_CREATED", message: "Appointment booked by SOFIA", entityType: "appointment", entityId: id });
  await notify(tx, {
    organizationId,
    type: "NEW_APPOINTMENT",
    title: `SOFIA a pris un rendez-vous : ${leadDisplayName(lead)}`,
    body: `${service.name}, ${formatDateTime(slot.startsAt, { timeZone: organization.timezone })}`,
    linkUrl: `/appointments?date=${input.day}`,
    entityType: "appointment",
    entityId: id,
    recipients: "team",
  });
  return { status: "booked", appointmentId: id, emailConfirmation };
}
