import "server-only";

import { and, asc, desc, eq, gt, gte, ilike, inArray, lt, lte, ne, or, sql } from "drizzle-orm";

import {
  computeDaySlots,
  DEFAULT_DURATION_MINUTES,
  findFreePractitioner,
  parseIsoDay,
  type BusyInterval,
  type TeamAvailability,
} from "@/lib/appointments";
import { leadDisplayName, type AppointmentStatus, type AttributionType, type LeadStatus } from "@/lib/crm";
import type { DateRange } from "@/lib/dashboard";
import { formatDateTime } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { zonedTimeToUtc } from "@/lib/timezone";
import type { AppointmentFormInput, AppointmentOutcome } from "@/lib/validation/appointments";
import type { TenantContext } from "@/server/auth/context";
import { FRESH_FOR, loadExternalBusy, refreshCalendars } from "@/server/calendars/sync";
import { withTenant, type Transaction } from "@/server/db/context";
import {
  appointments,
  businessClosures,
  businessHours,
  conversations,
  leadStatusChanges,
  leads,
  messages,
  practitioners,
  practitionerServices,
  revenueAttributions,
  services,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { recordAudit, recordEvent } from "@/server/observability/audit";
import type { RequestMeta } from "@/server/security/request";

import { requirePermission } from "./guards";
import { notify } from "./notifications";

/*
 * SOFIA's own agenda (specification §9). Slots come from the opening hours,
 * the closures, the service's duration and who is free, here and in the
 * establishment's other agendas (server/calendars); the same rules are
 * checked again, one booking at a time, when an appointment is written, so
 * two people can never take the same slot. SOFIA books through the same rules
 * (sofia-bookings.ts).
 */

const MINUTE = 60_000;
const DAY = 24 * 3600 * 1000;
/** Appointments that occupy the agenda. */
const ACTIVE: AppointmentStatus[] = ["PENDING", "CONFIRMED"];
/** A request SOFIA collected stays hers for two weeks: booked by the team after that, it is the team's. */
const SOFIA_REQUEST_WINDOW_DAYS = 14;

// ─── Reading ────────────────────────────────────────────────────────────────

export interface AgendaAppointment {
  id: string;
  leadId: string;
  leadName: string;
  leadPhone: string | null;
  serviceId: string | null;
  serviceName: string | null;
  practitionerId: string | null;
  practitionerName: string | null;
  startsAt: Date;
  endsAt: Date;
  status: AppointmentStatus;
  priceCents: number | null;
  notes: string | null;
  /** Credited to SOFIA in "CA récupéré". */
  attribution: AttributionType | null;
  conversationId: string | null;
}

/** Appointments of a range; those moved to another slot are left out (the new one is there). */
export async function listAppointments(tx: Transaction, organizationId: string, range: DateRange): Promise<AgendaAppointment[]> {
  const rows = await tx
    .select({
      appointment: appointments,
      lead: { firstName: leads.firstName, lastName: leads.lastName, phone: leads.phone, email: leads.email, instagramHandle: leads.instagramHandle },
      serviceName: services.name,
      practitionerName: practitioners.name,
      attribution: revenueAttributions.attributionType,
    })
    .from(appointments)
    .innerJoin(leads, eq(leads.id, appointments.leadId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(practitioners, eq(practitioners.id, appointments.practitionerId))
    .leftJoin(revenueAttributions, eq(revenueAttributions.appointmentId, appointments.id))
    .where(
      and(
        eq(appointments.organizationId, organizationId),
        gte(appointments.startsAt, range.from),
        lt(appointments.startsAt, range.to),
        ne(appointments.status, "RESCHEDULED"),
      ),
    )
    .orderBy(asc(appointments.startsAt), asc(appointments.id));
  return rows.map(({ appointment, lead, serviceName, practitionerName, attribution }) => ({
    id: appointment.id,
    leadId: appointment.leadId,
    leadName: leadDisplayName(lead),
    leadPhone: lead.phone,
    serviceId: appointment.serviceId,
    serviceName,
    practitionerId: appointment.practitionerId,
    practitionerName,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    status: appointment.status,
    priceCents: appointment.priceCents,
    notes: appointment.notes,
    attribution,
    conversationId: appointment.conversationId,
  }));
}

/** Past appointments whose outcome nobody recorded: their revenue is not confirmed yet. */
export async function countAppointmentsToClose(tx: Transaction, organizationId: string, now: Date): Promise<number> {
  return tx.$count(
    appointments,
    and(eq(appointments.organizationId, organizationId), inArray(appointments.status, ACTIVE), lte(appointments.endsAt, now)),
  );
}

export async function getAgendaSettings(tx: Transaction, organizationId: string) {
  const [hours, team, catalog] = [
    await tx.select().from(businessHours).where(eq(businessHours.organizationId, organizationId)).orderBy(asc(businessHours.dayOfWeek), asc(businessHours.opensAt)),
    await tx
      .select({ id: practitioners.id, name: practitioners.name })
      .from(practitioners)
      .where(and(eq(practitioners.organizationId, organizationId), eq(practitioners.isActive, true)))
      .orderBy(asc(practitioners.name)),
    await tx
      .select({ id: services.id, name: services.name, durationMinutes: services.durationMinutes, priceCents: services.priceCents })
      .from(services)
      .where(and(eq(services.organizationId, organizationId), eq(services.isActive, true)))
      .orderBy(asc(services.sortOrder), asc(services.name)),
  ];
  return { hours: hours.map(({ dayOfWeek, opensAt, closesAt }) => ({ dayOfWeek, opensAt, closesAt })), practitioners: team, services: catalog };
}

export interface LeadOption {
  id: string;
  name: string;
  detail: string | null;
}

function toLeadOption(row: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null; instagramHandle: string | null }): LeadOption {
  const name = leadDisplayName(row);
  const detail = [row.phone && formatPhone(row.phone), row.email].find((value) => value && value !== name) ?? null;
  return { id: row.id, name, detail };
}

const leadColumns = {
  id: leads.id,
  firstName: leads.firstName,
  lastName: leads.lastName,
  phone: leads.phone,
  email: leads.email,
  instagramHandle: leads.instagramHandle,
};

export async function getLeadOption(tx: Transaction, organizationId: string, leadId: string): Promise<LeadOption | null> {
  const [row] = await tx.select(leadColumns).from(leads).where(and(eq(leads.organizationId, organizationId), eq(leads.id, leadId))).limit(1);
  return row ? toLeadOption(row) : null;
}

/** Contacts by name, phone or email, the most recently active first. */
export async function searchLeadOptions(ctx: TenantContext, query: string): Promise<LeadOption[]> {
  requirePermission(ctx.can("appointments:write") && ctx.can("leads:read"));
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
  const digits = q.replace(/\D/g, "").replace(/^0/, "");
  return withTenant(ctx.organization.id, async (tx) => {
    const rows = await tx
      .select(leadColumns)
      .from(leads)
      .where(
        and(
          eq(leads.organizationId, ctx.organization.id),
          or(
            ilike(sql`coalesce(${leads.firstName}, '') || ' ' || coalesce(${leads.lastName}, '')`, pattern),
            ilike(sql`coalesce(${leads.lastName}, '') || ' ' || coalesce(${leads.firstName}, '')`, pattern),
            ilike(leads.email, pattern),
            digits.length >= 4 ? sql`${leads.phone} like ${`%${digits}%`}` : undefined,
          ),
        ),
      )
      .orderBy(sql`${leads.lastInteractionAt} desc nulls last`, asc(leads.id))
      .limit(8);
    return rows.map(toLeadOption);
  });
}

// ─── Availability ───────────────────────────────────────────────────────────

async function loadService(tx: Transaction, organizationId: string, serviceId: string) {
  const [service] = await tx
    .select({ id: services.id, name: services.name, priceCents: services.priceCents, durationMinutes: services.durationMinutes, isActive: services.isActive })
    .from(services)
    .where(and(eq(services.organizationId, organizationId), eq(services.id, serviceId)))
    .limit(1);
  if (!service) throw new AppError("VALIDATION", "Prestation introuvable.", { fieldErrors: { serviceId: ["Prestation introuvable."] } });
  return service;
}

export async function loadTeam(tx: Transaction, organizationId: string, serviceId: string | null): Promise<TeamAvailability> {
  const team = (
    await tx
      .select({ id: practitioners.id })
      .from(practitioners)
      .where(and(eq(practitioners.organizationId, organizationId), eq(practitioners.isActive, true)))
      .orderBy(asc(practitioners.name))
  ).map((row) => row.id);
  const linked = serviceId
    ? (
        await tx
          .select({ id: practitionerServices.practitionerId })
          .from(practitionerServices)
          .where(and(eq(practitionerServices.organizationId, organizationId), eq(practitionerServices.serviceId, serviceId)))
      ).map((row) => row.id)
    : [];
  const eligible = team.filter((id) => linked.includes(id));
  // Nobody linked to the service: the establishment has not said who does what, so anyone may.
  return { team, eligible: eligible.length ? eligible : team };
}

/** When the team is taken: the platform's appointments, and the other agendas as last read (server/calendars/sync.ts). */
export async function loadBusy(tx: Transaction, organizationId: string, range: DateRange, excludeId: string | null): Promise<BusyInterval[]> {
  const own: BusyInterval[] = await tx
    .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt, practitionerId: appointments.practitionerId })
    .from(appointments)
    .where(
      and(
        eq(appointments.organizationId, organizationId),
        inArray(appointments.status, ACTIVE),
        lt(appointments.startsAt, range.to),
        gt(appointments.endsAt, range.from),
        excludeId ? ne(appointments.id, excludeId) : undefined,
      ),
    );
  const external: BusyInterval[] = await loadExternalBusy(tx, organizationId, range);
  if (excludeId && external.length > 0) {
    // An agenda that subscribes to ours gives the appointment back as an event of its own: moved, it leaves its hour there too.
    const [moved] = await tx
      .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt, practitionerId: appointments.practitionerId })
      .from(appointments)
      .where(and(eq(appointments.organizationId, organizationId), eq(appointments.id, excludeId)))
      .limit(1);
    const copy = external.findIndex(
      (entry) =>
        entry.startsAt.getTime() === moved?.startsAt.getTime() &&
        entry.endsAt.getTime() === moved.endsAt.getTime() &&
        (entry.practitionerId === null || entry.practitionerId === moved.practitionerId),
    );
    if (copy >= 0) external.splice(copy, 1);
  }
  return [...own, ...external];
}

/** Opening ranges of a calendar day; none on a closure. */
async function loadDayHours(tx: Transaction, organizationId: string, day: string) {
  const parts = parseIsoDay(day);
  if (!parts) return [];
  const [closure] = await tx
    .select({ id: businessClosures.id })
    .from(businessClosures)
    .where(and(eq(businessClosures.organizationId, organizationId), lte(businessClosures.startsOn, day), gte(businessClosures.endsOn, day)))
    .limit(1);
  if (closure) return [];
  return tx
    .select({ opensAt: businessHours.opensAt, closesAt: businessHours.closesAt })
    .from(businessHours)
    .where(and(eq(businessHours.organizationId, organizationId), eq(businessHours.dayOfWeek, parts.weekday)));
}

async function daySlots(
  tx: Transaction,
  organizationId: string,
  timeZone: string,
  input: { serviceId: string | null; durationMinutes: number; practitionerId: string | null; day: string; excludeId: string | null },
  now: Date,
) {
  const parts = parseIsoDay(input.day)!;
  const from = zonedTimeToUtc(parts, timeZone);
  const range = { from, to: new Date(from.getTime() + 26 * 3600 * 1000) };
  const availability = await loadTeam(tx, organizationId, input.serviceId);
  const busy = await loadBusy(tx, organizationId, range, input.excludeId);
  const slots = computeDaySlots({
    day: input.day,
    timeZone,
    hours: await loadDayHours(tx, organizationId, input.day),
    durationMinutes: input.durationMinutes,
    busy,
    availability,
    practitionerId: input.practitionerId,
    now,
  });
  return { slots, busy, availability };
}

export async function getFreeSlots(
  ctx: TenantContext,
  input: { serviceId: string; practitionerId: string | null; day: string; excludeId: string | null },
  now = new Date(),
): Promise<string[]> {
  requirePermission(ctx.can("appointments:read"));
  const organizationId = ctx.organization.id;
  await refreshCalendars(organizationId, FRESH_FOR.look);
  return withTenant(organizationId, async (tx) => {
    const service = await loadService(tx, organizationId, input.serviceId);
    const { slots } = await daySlots(
      tx,
      organizationId,
      ctx.organization.timezone,
      { ...input, durationMinutes: service.durationMinutes ?? DEFAULT_DURATION_MINUTES },
      now,
    );
    return slots.map((slot) => slot.time);
  });
}

// ─── Writing ────────────────────────────────────────────────────────────────

/** Bookings of one establishment are written one after the other. */
export async function lockAgenda(tx: Transaction, organizationId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`agenda:${organizationId}`}, 0))`);
}

const SLOT_TAKEN = "Ce créneau n'est plus disponible. Choisissez-en un autre.";

interface SlotRequest {
  serviceId: string | null;
  durationMinutes: number;
  practitionerId: string | null;
  day: string;
  time: string;
  excludeId: string | null;
}

/** The slot if it is free in the agenda as it is now, with who takes it; null otherwise. Hold the agenda's lock to write it. */
export async function findSlot(tx: Transaction, organization: { id: string; timezone: string }, input: SlotRequest, now: Date) {
  const { slots, busy, availability } = await daySlots(tx, organization.id, organization.timezone, input, now);
  const slot = slots.find((candidate) => candidate.time === input.time);
  if (!slot) return null;
  const endsAt = new Date(slot.startsAt.getTime() + input.durationMinutes * MINUTE);
  const practitionerId = findFreePractitioner(slot.startsAt, endsAt, busy, availability, input.practitionerId);
  return practitionerId === false ? null : { startsAt: slot.startsAt, endsAt, practitionerId };
}

async function reserve(tx: Transaction, ctx: TenantContext, input: SlotRequest, now: Date) {
  const slot = await findSlot(tx, ctx.organization, input, now);
  if (!slot) throw new AppError("CONFLICT", SLOT_TAKEN, { fieldErrors: { time: [SLOT_TAKEN] } });
  return slot;
}

/** Moves a contact in the pipeline, with who did it: a member of the team, or SOFIA (no user). */
export async function moveLead(tx: Transaction, organizationId: string, userId: string | null, leadId: string, status: LeadStatus, reason: string) {
  const [lead] = await tx.select({ status: leads.status }).from(leads).where(eq(leads.id, leadId)).for("update");
  if (!lead || lead.status === status) return;
  await tx.update(leads).set({ status, updatedAt: new Date() }).where(eq(leads.id, leadId));
  await tx.insert(leadStatusChanges).values({
    organizationId,
    leadId,
    fromStatus: lead.status,
    toStatus: status,
    actorType: userId ? "USER" : "AI",
    actorUserId: userId,
    reason,
  });
}

/**
 * The booking request SOFIA took in conversation and the team is now
 * answering, if any: the appointment is then hers ("RDV généré par SOFIA").
 */
async function findSofiaRequest(tx: Transaction, organizationId: string, leadId: string, now: Date) {
  const [latest] = await tx
    .select({ createdAt: appointments.createdAt })
    .from(appointments)
    .where(and(eq(appointments.organizationId, organizationId), eq(appointments.leadId, leadId)))
    .orderBy(desc(appointments.createdAt))
    .limit(1);
  const [request] = await tx
    .select({ conversationId: messages.conversationId })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(
      and(
        eq(messages.organizationId, organizationId),
        eq(conversations.leadId, leadId),
        eq(messages.authorType, "AI"),
        sql`${messages.aiMetadata} -> 'action' ->> 'type' = 'booking_request'`,
        gt(messages.createdAt, new Date(now.getTime() - SOFIA_REQUEST_WINDOW_DAYS * DAY)),
        latest ? gt(messages.createdAt, latest.createdAt) : undefined,
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(1);
  return request ?? null;
}

export async function createAppointment(ctx: TenantContext, input: AppointmentFormInput, meta: RequestMeta, now = new Date()): Promise<{ id: string; startsAt: Date }> {
  requirePermission(ctx.can("appointments:write"));
  const organizationId = ctx.organization.id;
  await refreshCalendars(organizationId, FRESH_FOR.book);
  return withTenant(organizationId, async (tx) => {
    await lockAgenda(tx, organizationId);
    const lead = await getLeadOption(tx, organizationId, input.leadId);
    if (!lead) throw new AppError("VALIDATION", "Cette cliente n'existe plus.", { fieldErrors: { leadId: ["Cette cliente n'existe plus."] } });
    const service = await loadService(tx, organizationId, input.serviceId);
    if (!service.isActive) throw new AppError("VALIDATION", "Cette prestation n'est plus proposée.", { fieldErrors: { serviceId: ["Cette prestation n'est plus proposée."] } });
    const slot = await reserve(
      tx,
      ctx,
      { serviceId: service.id, durationMinutes: service.durationMinutes ?? DEFAULT_DURATION_MINUTES, practitionerId: input.practitionerId, day: input.day, time: input.time, excludeId: null },
      now,
    );
    const request = await findSofiaRequest(tx, organizationId, lead.id, now);

    const [created] = await tx
      .insert(appointments)
      .values({
        organizationId,
        leadId: lead.id,
        serviceId: service.id,
        practitionerId: slot.practitionerId,
        conversationId: request?.conversationId ?? null,
        status: "CONFIRMED",
        source: request ? "AI" : "STAFF",
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        priceCents: service.priceCents,
        currency: ctx.organization.currency,
        notes: input.notes,
        confirmedAt: now,
        createdByType: "USER",
        createdByUserId: ctx.user.id,
        createdAt: now,
      })
      .returning({ id: appointments.id });
    const id = created!.id;
    if (request && service.priceCents !== null) {
      await tx.insert(revenueAttributions).values({
        organizationId,
        leadId: lead.id,
        appointmentId: id,
        attributionType: "APPOINTMENT_GENERATED",
        revenueSource: "AI_CONVERSATION",
        amountCents: service.priceCents,
        currency: ctx.organization.currency,
        attributedAt: now,
      });
    }
    await moveLead(tx, organizationId, ctx.user.id, lead.id, "BOOKED", "Rendez-vous pris");
    await recordAudit(tx, {
      organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "appointment.created",
      entityType: "appointment",
      entityId: id,
      metadata: { leadId: lead.id, serviceId: service.id, startsAt: slot.startsAt.toISOString(), requestedThroughSofia: Boolean(request) },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    await recordEvent(tx, { organizationId, type: "APPOINTMENT_CREATED", message: "Appointment booked by the team", entityType: "appointment", entityId: id });
    await notify(tx, {
      organizationId,
      type: "NEW_APPOINTMENT",
      title: `Rendez-vous de ${lead.name}`,
      body: `${service.name}, ${formatDateTime(slot.startsAt, { timeZone: ctx.organization.timezone })}`,
      linkUrl: `/appointments?date=${input.day}`,
      entityType: "appointment",
      entityId: id,
      recipients: "team",
      excludeUserId: ctx.user.id,
    });
    return { id, startsAt: slot.startsAt };
  });
}

async function lockAppointment(tx: Transaction, organizationId: string, appointmentId: string) {
  const [appointment] = await tx
    .select()
    .from(appointments)
    .where(and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId)))
    .for("update");
  if (!appointment) throw new AppError("NOT_FOUND", "Ce rendez-vous n'existe plus.");
  return appointment;
}

const isActive = (status: AppointmentStatus) => ACTIVE.includes(status);

/** Moves an appointment, or books a new one after a no-show. SOFIA's credit follows the appointment. */
export async function moveAppointment(
  ctx: TenantContext,
  input: { appointmentId: string; day: string; time: string },
  meta: RequestMeta,
  now = new Date(),
): Promise<{ id: string; startsAt: Date }> {
  requirePermission(ctx.can("appointments:write"));
  const organizationId = ctx.organization.id;
  await refreshCalendars(organizationId, FRESH_FOR.book);
  return withTenant(organizationId, async (tx) => {
    await lockAgenda(tx, organizationId);
    const previous = await lockAppointment(tx, organizationId, input.appointmentId);
    const afterNoShow = previous.status === "NO_SHOW";
    if (!isActive(previous.status) && !afterNoShow) throw new AppError("CONFLICT", "Ce rendez-vous ne peut plus être déplacé.");
    const durationMinutes = Math.round((previous.endsAt.getTime() - previous.startsAt.getTime()) / MINUTE);
    const availability = await loadTeam(tx, organizationId, previous.serviceId);
    // A practitioner who left the team cannot be kept.
    const practitionerId = previous.practitionerId && availability.team.includes(previous.practitionerId) ? previous.practitionerId : null;
    const slot = await reserve(tx, ctx, { serviceId: previous.serviceId, durationMinutes, practitionerId, day: input.day, time: input.time, excludeId: previous.id }, now);

    const [created] = await tx
      .insert(appointments)
      .values({
        organizationId,
        leadId: previous.leadId,
        serviceId: previous.serviceId,
        practitionerId: slot.practitionerId,
        conversationId: previous.conversationId,
        status: "CONFIRMED",
        source: afterNoShow ? "STAFF" : previous.source,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        priceCents: previous.priceCents,
        currency: previous.currency,
        notes: previous.notes,
        confirmedAt: now,
        rescheduledFromId: previous.id,
        // The same event in the agendas that have a copy: it moves there too.
        externalEventId: afterNoShow ? null : (previous.externalEventId ?? previous.id),
        createdByType: "USER",
        createdByUserId: ctx.user.id,
        createdAt: now,
      })
      .returning({ id: appointments.id });
    const id = created!.id;
    if (!afterNoShow) {
      await tx.update(appointments).set({ status: "RESCHEDULED", updatedAt: now }).where(eq(appointments.id, previous.id));
      await tx.update(revenueAttributions).set({ appointmentId: id, updatedAt: now }).where(eq(revenueAttributions.appointmentId, previous.id));
    }
    await moveLead(tx, organizationId, ctx.user.id, previous.leadId, "BOOKED", afterNoShow ? "Nouveau rendez-vous après un no-show" : "Rendez-vous déplacé");
    await recordAudit(tx, {
      organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "appointment.moved",
      entityType: "appointment",
      entityId: id,
      metadata: { from: previous.startsAt.toISOString(), to: slot.startsAt.toISOString(), previousId: previous.id },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    await recordEvent(tx, { organizationId, type: "APPOINTMENT_UPDATED", message: "Appointment moved by the team", entityType: "appointment", entityId: id });
    return { id, startsAt: slot.startsAt };
  });
}

/** Records what happened: confirmed, honoured, missed or cancelled. Revenue follows. */
export async function setAppointmentOutcome(
  ctx: TenantContext,
  input: { appointmentId: string; outcome: AppointmentOutcome },
  meta: RequestMeta,
  now = new Date(),
): Promise<void> {
  requirePermission(ctx.can("appointments:write"));
  const organizationId = ctx.organization.id;
  await withTenant(organizationId, async (tx) => {
    const appointment = await lockAppointment(tx, organizationId, input.appointmentId);
    if (appointment.status === input.outcome) return;
    if (!isActive(appointment.status)) throw new AppError("CONFLICT", "Ce rendez-vous est déjà clos.");
    const happened = input.outcome === "COMPLETED" || input.outcome === "NO_SHOW";
    if (happened && appointment.startsAt > now) throw new AppError("CONFLICT", "Ce rendez-vous n'a pas encore eu lieu.");

    await tx
      .update(appointments)
      .set({
        status: input.outcome,
        updatedAt: now,
        ...(input.outcome === "CONFIRMED" ? { confirmedAt: now } : {}),
        ...(input.outcome === "COMPLETED" ? { completedAt: now } : {}),
        ...(input.outcome === "NO_SHOW" ? { noShowAt: now } : {}),
        ...(input.outcome === "CANCELLED" ? { cancelledAt: now } : {}),
      })
      .where(eq(appointments.id, appointment.id));

    if (input.outcome === "COMPLETED") {
      const [credited] = await tx
        .update(revenueAttributions)
        .set({ status: "CONFIRMED", confirmedAt: now, updatedAt: now })
        .where(eq(revenueAttributions.appointmentId, appointment.id))
        .returning({ amountCents: revenueAttributions.amountCents });
      await tx
        .update(leads)
        .set({
          isExistingClient: true,
          visitCount: sql`${leads.visitCount} + 1`,
          firstVisitAt: sql`coalesce(${leads.firstVisitAt}, ${appointment.startsAt})`,
          lastAppointmentAt: sql`greatest(${leads.lastAppointmentAt}, ${appointment.startsAt})`,
          generatedValueCents: sql`${leads.generatedValueCents} + ${credited?.amountCents ?? 0}`,
          ...(appointment.priceCents === null ? {} : { lifetimeValueCents: sql`coalesce(${leads.lifetimeValueCents}, 0) + ${appointment.priceCents}` }),
          updatedAt: now,
        })
        .where(eq(leads.id, appointment.leadId));
    } else if (input.outcome !== "CONFIRMED") {
      await tx
        .update(revenueAttributions)
        .set({ status: "CANCELLED", cancelledAt: now, updatedAt: now })
        .where(eq(revenueAttributions.appointmentId, appointment.id));
    }

    // Another appointment ahead: the contact stays "RDV pris".
    const [next] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(and(eq(appointments.leadId, appointment.leadId), inArray(appointments.status, ACTIVE), gt(appointments.startsAt, now)))
      .limit(1);
    if (input.outcome !== "CONFIRMED" && !next) {
      const reason = { COMPLETED: "Rendez-vous honoré", NO_SHOW: "Absente au rendez-vous", CANCELLED: "Rendez-vous annulé" }[input.outcome];
      await moveLead(tx, organizationId, ctx.user.id, appointment.leadId, input.outcome, reason);
    }

    await recordAudit(tx, {
      organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: `appointment.${input.outcome.toLowerCase()}`,
      entityType: "appointment",
      entityId: appointment.id,
      metadata: { leadId: appointment.leadId, startsAt: appointment.startsAt.toISOString() },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    await recordEvent(tx, {
      organizationId,
      type: "APPOINTMENT_UPDATED",
      message: `Appointment ${input.outcome.toLowerCase()} by the team`,
      entityType: "appointment",
      entityId: appointment.id,
    });
    if (input.outcome === "CANCELLED" || input.outcome === "NO_SHOW") {
      const lead = await getLeadOption(tx, organizationId, appointment.leadId);
      await notify(tx, {
        organizationId,
        type: input.outcome === "CANCELLED" ? "APPOINTMENT_CANCELLED" : "NO_SHOW",
        title: input.outcome === "CANCELLED" ? `Rendez-vous annulé : ${lead?.name ?? "contact"}` : `${lead?.name ?? "Une cliente"} n'est pas venue`,
        body: formatDateTime(appointment.startsAt, { timeZone: ctx.organization.timezone }),
        linkUrl: `/leads/${appointment.leadId}`,
        entityType: "appointment",
        entityId: appointment.id,
        recipients: "team",
        excludeUserId: ctx.user.id,
      });
    }
  });
}
