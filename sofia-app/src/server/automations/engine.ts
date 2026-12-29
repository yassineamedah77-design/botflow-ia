import "server-only";

import { and, asc, count, desc, eq, exists, gt, gte, inArray, isNotNull, isNull, lte, ne, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  AUTOMATION_DELAYS,
  AUTOMATION_TYPES,
  automationConfig,
  dueFollowUp,
  dueReminder,
  mayContact,
  nextSendingTime,
  readAutomationSettings,
  fillCampaignText,
  type AutomationSettings,
  type AutomationType,
  type OutreachType,
} from "@/lib/automations";
import { sendCalendarInvites } from "@/server/calendars/outgoing";
import { withSystem, withTenant, type Transaction } from "@/server/db/context";
import {
  appointments,
  automations,
  businessProfiles,
  calendarFeeds,
  campaignRecipients,
  campaigns,
  conversations,
  followups,
  leads,
  messages,
  organizations,
  practitioners,
  revenueAttributions,
  services,
} from "@/server/db/schema";
import { sendEmail } from "@/server/email";
import { env } from "@/server/env";
import { recordEvent } from "@/server/observability/audit";
import { logger } from "@/server/observability/logger";
import { generateToken, sha256Hex } from "@/server/security/crypto";
import { notify } from "@/server/services/notifications";

import { composeMessage, messageLanguage, renderMessage, type CustomerMessage, type Establishment } from "./messages";

/*
 * Automatic emails, establishment by establishment.
 *
 * Every pass plans what has become due from the agenda and the conversations
 * themselves (nothing to keep in step when an appointment moves or a client
 * answers), queues each message once thanks to its `dedupeKey`, then sends
 * the queue. Everything is checked again just before sending. Two passes may
 * overlap: the unique key and `SKIP LOCKED` keep each message to one email.
 *
 * Demonstration establishments go through the same steps, but no email
 * leaves: their contacts are fictional.
 */

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 25;
/** An interrupted send may have left: it is closed, never sent a second time. */
const STUCK_AFTER = 15 * MINUTE;
/** Offers and follow-ups leave room in the email provider's daily quota for bookings and passwords. */
export const DAILY_MARKETING_EMAILS = 200;
const ATTRIBUTION_WINDOW = 30 * DAY;

const ACTIVE = ["PENDING", "CONFIRMED"] as const;
const FOLLOWED_STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "HOT"] as const;
const MARKETING: readonly OutreachType[] = ["LEAD_RECOVERY", "REACTIVATION"];

export const EVENT_LABELS: Record<OutreachType, string> = {
  APPOINTMENT_CONFIRMATION: "Confirmation de rendez-vous",
  APPOINTMENT_REMINDER: "Rappel de rendez-vous",
  NO_SHOW_RECOVERY: "Relance après absence",
  LEAD_RECOVERY: "Relance d'une demande",
  REACTIVATION: "Campagne de réactivation",
};

export async function loadAutomationSettings(tx: Transaction, organizationId: string): Promise<Record<AutomationType, AutomationSettings>> {
  const rows = await tx.select().from(automations).where(eq(automations.organizationId, organizationId));
  return Object.fromEntries(
    AUTOMATION_TYPES.map((type) => [type, readAutomationSettings(type, rows.find((row) => row.type === type))]),
  ) as Record<AutomationType, AutomationSettings>;
}

/** Every automation on, with all its steps: how a demonstration starts. */
export async function enableAllAutomations(tx: Transaction, organizationId: string, now: Date) {
  for (const type of AUTOMATION_TYPES) {
    await tx
      .update(automations)
      .set({ isEnabled: true, config: automationConfig(type, AUTOMATION_DELAYS[type], now), updatedAt: now })
      .where(and(eq(automations.organizationId, organizationId), eq(automations.type, type)));
  }
}

interface Tenant {
  id: string;
  timezone: string;
  isDemo: boolean;
}

type Planned = Pick<typeof followups.$inferInsert, "automationType" | "leadId" | "conversationId" | "appointmentId" | "step"> & { dedupeKey: string };

// ─── Planning ───────────────────────────────────────────────────────────────

const later = alias(appointments, "later_appointment");

/** Someone who has booked again needs no follow-up. */
const nothingBooked = (tx: Transaction, now: Date) =>
  notExists(
    tx
      .select({ one: sql`1` })
      .from(later)
      .where(and(eq(later.leadId, leads.id), inArray(later.status, [...ACTIVE]), gt(later.startsAt, now))),
  );

const latest = (a: Date, b: Date) => (a > b ? a : b);

async function planConfirmations(tx: Transaction, org: Tenant, enabledAt: Date, now: Date): Promise<Planned[]> {
  const since = latest(enabledAt, new Date(now.getTime() - DAY));
  const rows = await tx
    .select({ id: appointments.id, status: appointments.status, leadId: appointments.leadId, conversationId: appointments.conversationId })
    .from(appointments)
    .innerJoin(leads, eq(leads.id, appointments.leadId))
    .where(
      and(
        eq(appointments.organizationId, org.id),
        isNotNull(leads.email),
        gt(appointments.startsAt, now),
        or(
          and(eq(appointments.status, "CONFIRMED"), gte(appointments.confirmedAt, since)),
          and(eq(appointments.status, "CANCELLED"), gte(appointments.cancelledAt, since)),
        ),
      ),
    );
  return rows.map((row) => ({
    automationType: "APPOINTMENT_CONFIRMATION",
    leadId: row.leadId,
    conversationId: row.conversationId,
    appointmentId: row.id,
    dedupeKey: `${row.status === "CANCELLED" ? "cancelled" : "booked"}:${row.id}`,
  }));
}

async function planReminders(tx: Transaction, org: Tenant, settings: AutomationSettings, now: Date): Promise<Planned[]> {
  if (settings.delays.length === 0) return [];
  const horizon = new Date(now.getTime() + Math.max(...settings.delays) * MINUTE);
  const rows = await tx
    .select({ id: appointments.id, leadId: appointments.leadId, conversationId: appointments.conversationId, startsAt: appointments.startsAt, createdAt: appointments.createdAt })
    .from(appointments)
    .innerJoin(leads, eq(leads.id, appointments.leadId))
    .where(and(eq(appointments.organizationId, org.id), isNotNull(leads.email), inArray(appointments.status, [...ACTIVE]), gt(appointments.startsAt, now), lte(appointments.startsAt, horizon)));
  return rows.flatMap((row) => {
    const delay = dueReminder({ startsAt: row.startsAt, bookedAt: row.createdAt, enabledAt: settings.enabledAt!, delays: settings.delays, now });
    if (delay === null) return [];
    return [{ automationType: "APPOINTMENT_REMINDER", leadId: row.leadId, conversationId: row.conversationId, appointmentId: row.id, step: settings.delays.indexOf(delay) + 1, dedupeKey: `reminder:${row.id}:${delay}` }];
  });
}

async function planNoShows(tx: Transaction, org: Tenant, settings: AutomationSettings, now: Date): Promise<Planned[]> {
  const rows = await tx
    .select({ id: appointments.id, leadId: appointments.leadId, conversationId: appointments.conversationId, noShowAt: appointments.noShowAt })
    .from(appointments)
    .innerJoin(leads, eq(leads.id, appointments.leadId))
    .where(
      and(
        eq(appointments.organizationId, org.id),
        eq(appointments.status, "NO_SHOW"),
        gte(appointments.noShowAt, latest(settings.enabledAt!, new Date(now.getTime() - 7 * DAY))),
        isNotNull(leads.email),
        nothingBooked(tx, now),
      ),
    );
  return rows.flatMap((row) => {
    const due = dueFollowUp({ since: row.noShowAt!, delays: settings.delays, now });
    return due ? [{ automationType: "NO_SHOW_RECOVERY", leadId: row.leadId, conversationId: row.conversationId, appointmentId: row.id, step: due.step, dedupeKey: `noshow:${row.id}:${due.delay}` }] : [];
  });
}

/** Prospects who stopped answering after our last message. */
async function planLeads(tx: Transaction, org: Tenant, settings: AutomationSettings, now: Date): Promise<Planned[]> {
  const rows = await tx
    .select({
      conversationId: conversations.id,
      leadId: conversations.leadId,
      lastInboundAt: conversations.lastInboundAt,
      lastOutboundAt: conversations.lastOutboundAt,
      waitsForTeam: sql<boolean>`${conversations.humanRequestedAt} is not null and ${conversations.handlingMode} = 'AI_ACTIVE'`,
    })
    .from(conversations)
    .innerJoin(leads, eq(leads.id, conversations.leadId))
    .where(
      and(
        eq(conversations.organizationId, org.id),
        gte(conversations.lastInboundAt, latest(settings.enabledAt!, new Date(now.getTime() - 10 * DAY))),
        isNotNull(leads.email),
        inArray(leads.status, [...FOLLOWED_STATUSES]),
        nothingBooked(tx, now),
      ),
    )
    .orderBy(desc(conversations.lastMessageAt));
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    // Only the latest conversation of each person says who is waiting for whom.
    if (seen.has(row.leadId)) return [];
    seen.add(row.leadId);
    if (row.waitsForTeam || !row.lastOutboundAt || !row.lastInboundAt || row.lastOutboundAt < row.lastInboundAt) return [];
    const due = dueFollowUp({ since: row.lastOutboundAt, delays: settings.delays, now });
    if (!due) return [];
    return [{ automationType: "LEAD_RECOVERY", leadId: row.leadId, conversationId: row.conversationId, step: due.step, dedupeKey: `lead:${row.leadId}:${row.lastInboundAt.getTime()}:${due.delay}` }];
  });
}

/** Queues messages once each. Contacts who may not be written to are left out. */
export async function enqueue(tx: Transaction, org: Tenant, planned: Planned[], now: Date): Promise<number> {
  if (planned.length === 0) return 0;
  const people = await tx
    .select({ id: leads.id, marketingConsent: leads.marketingConsent, optedOutAt: leads.optedOutAt, isExistingClient: leads.isExistingClient })
    .from(leads)
    .where(and(eq(leads.organizationId, org.id), inArray(leads.id, [...new Set(planned.map((item) => item.leadId))])));
  const byId = new Map(people.map((person) => [person.id, person]));
  const allowed = planned.filter((item) => byId.has(item.leadId) && mayContact(item.automationType, byId.get(item.leadId)!));
  if (allowed.length === 0) return 0;
  const inserted = await tx
    .insert(followups)
    .values(
      allowed.map((item) => ({
        ...item,
        organizationId: org.id,
        channel: "EMAIL" as const,
        createdAt: now,
        // Fictional clients do not sleep: a demo shows its message at once.
        scheduledAt: org.isDemo ? now : nextSendingTime(item.automationType, now, org.timezone),
      })),
    )
    .onConflictDoNothing({ target: [followups.organizationId, followups.dedupeKey] })
    .returning({ id: followups.id });
  return inserted.length;
}

export async function planAutomations(tx: Transaction, org: Tenant, now: Date): Promise<number> {
  const settings = await loadAutomationSettings(tx, org.id);
  const on = (type: AutomationType) => settings[type].isEnabled && settings[type].enabledAt !== null;
  const planned: Planned[] = [];
  if (on("APPOINTMENT_CONFIRMATION")) planned.push(...(await planConfirmations(tx, org, settings.APPOINTMENT_CONFIRMATION.enabledAt!, now)));
  if (on("APPOINTMENT_REMINDER")) planned.push(...(await planReminders(tx, org, settings.APPOINTMENT_REMINDER, now)));
  if (on("NO_SHOW_RECOVERY")) planned.push(...(await planNoShows(tx, org, settings.NO_SHOW_RECOVERY, now)));
  if (on("LEAD_RECOVERY")) planned.push(...(await planLeads(tx, org, settings.LEAD_RECOVERY, now)));
  return enqueue(tx, org, planned, now);
}

// ─── Sending ────────────────────────────────────────────────────────────────

async function claimDue(tx: Transaction, organizationId: string, marketingAllowed: number, now: Date) {
  await tx
    .update(followups)
    .set({ status: "FAILED", lastError: "Envoi interrompu", processedAt: now, updatedAt: now })
    .where(and(eq(followups.organizationId, organizationId), eq(followups.status, "PROCESSING"), lte(followups.updatedAt, new Date(now.getTime() - STUCK_AFTER))));

  const claim = async (marketing: boolean, limit: number) => {
    if (limit <= 0) return [];
    const due = await tx
      .select({ id: followups.id })
      .from(followups)
      .where(
        and(
          eq(followups.organizationId, organizationId),
          eq(followups.status, "SCHEDULED"),
          eq(followups.channel, "EMAIL"),
          lte(followups.scheduledAt, now),
          marketing ? inArray(followups.automationType, [...MARKETING]) : sql`${followups.automationType} not in ('LEAD_RECOVERY', 'REACTIVATION')`,
        ),
      )
      .orderBy(asc(followups.scheduledAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];
    return tx
      .update(followups)
      .set({ status: "PROCESSING", attempts: sql`${followups.attempts} + 1`, updatedAt: now })
      .where(inArray(followups.id, due.map((row) => row.id)))
      .returning();
  };
  // The client's own visit first, offers after.
  const service = await claim(false, BATCH_SIZE);
  return [...service, ...(await claim(true, Math.min(BATCH_SIZE - service.length, marketingAllowed)))];
}

type Claimed = Awaited<ReturnType<typeof claimDue>>[number];

export async function loadEstablishment(tx: Transaction, organizationId: string): Promise<Establishment & { defaultLanguage: string }> {
  const [row] = await tx
    .select({ name: organizations.name, timezone: organizations.timezone, defaultLanguage: organizations.defaultLanguage, profile: businessProfiles })
    .from(organizations)
    .leftJoin(businessProfiles, eq(businessProfiles.organizationId, organizations.id))
    .where(eq(organizations.id, organizationId));
  if (!row) throw new Error("Establishment not found");
  const { profile } = row;
  const city = [profile?.postalCode, profile?.city].filter(Boolean).join(" ");
  return {
    name: row.name,
    timezone: row.timezone,
    defaultLanguage: row.defaultLanguage,
    phone: profile?.phone ?? null,
    email: profile?.email ?? null,
    address: [profile?.addressLine, city].filter(Boolean).join(", ") || null,
    websiteUrl: profile?.websiteUrl ?? null,
    cancellationPolicy: profile?.cancellationPolicy ?? null,
  };
}

type Prepared = { skip: string } | { to: string; firstName: string | null; language: string | null; message: CustomerMessage };

/** Reads everything again: the visit may have moved, the client may have answered or said stop since. */
async function prepare(tx: Transaction, followup: Claimed, now: Date): Promise<Prepared> {
  const [lead] = await tx.select().from(leads).where(eq(leads.id, followup.leadId));
  if (!lead?.email) return { skip: "Adresse email retirée" };
  if (!mayContact(followup.automationType, lead)) return { skip: "Ne souhaite plus être contactée" };
  const person = { to: lead.email, firstName: lead.firstName, language: lead.language };

  if (followup.automationType === "REACTIVATION") {
    const [campaign] = followup.campaignId ? await tx.select().from(campaigns).where(eq(campaigns.id, followup.campaignId)) : [];
    if (!campaign || campaign.status !== "RUNNING") return { skip: "Campagne arrêtée" };
    return {
      ...person,
      message: { type: "REACTIVATION", subject: fillCampaignText(campaign.subject ?? campaign.name, lead.firstName), body: fillCampaignText(campaign.messageTemplate, lead.firstName) },
    };
  }

  if (followup.automationType === "LEAD_RECOVERY") {
    const [conversation] = followup.conversationId ? await tx.select().from(conversations).where(eq(conversations.id, followup.conversationId)) : [];
    const manual = followup.dedupeKey?.startsWith("manual:");
    if (!manual && conversation?.lastInboundAt && conversation.lastInboundAt > followup.createdAt) return { skip: "A répondu entre-temps" };
    const [booked] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(and(eq(appointments.leadId, lead.id), inArray(appointments.status, [...ACTIVE]), gt(appointments.startsAt, now)))
      .limit(1);
    if (booked) return { skip: "A pris rendez-vous" };
    const [service] = lead.interestedServiceId ? await tx.select({ name: services.name }).from(services).where(eq(services.id, lead.interestedServiceId)) : [];
    return { ...person, message: { type: "LEAD_RECOVERY", step: followup.step, service: service?.name ?? null } };
  }

  const [visit] = followup.appointmentId
    ? await tx
        .select({ appointment: appointments, service: services.name, practitioner: practitioners.name })
        .from(appointments)
        .leftJoin(services, eq(services.id, appointments.serviceId))
        .leftJoin(practitioners, eq(practitioners.id, appointments.practitionerId))
        .where(eq(appointments.id, followup.appointmentId))
    : [];
  if (!visit) return { skip: "Rendez-vous supprimé" };
  const { appointment } = visit;
  const details = { startsAt: appointment.startsAt, service: visit.service, practitioner: visit.practitioner };

  if (followup.automationType === "NO_SHOW_RECOVERY") {
    const [again] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(and(eq(appointments.leadId, lead.id), inArray(appointments.status, [...ACTIVE]), gt(appointments.startsAt, now)))
      .limit(1);
    if (again || appointment.status !== "NO_SHOW") return { skip: "A repris rendez-vous" };
    return { ...person, message: { type: "NO_SHOW_RECOVERY", step: followup.step, startsAt: appointment.startsAt } };
  }

  if (appointment.startsAt <= now) return { skip: "Rendez-vous passé" };
  if (followup.automationType === "APPOINTMENT_REMINDER") {
    if (!(ACTIVE as readonly string[]).includes(appointment.status)) return { skip: "Rendez-vous déplacé ou annulé" };
    return { ...person, message: { type: "APPOINTMENT_REMINDER", ...details } };
  }

  const cancelled = followup.dedupeKey?.startsWith("cancelled:") ?? false;
  if (cancelled ? appointment.status !== "CANCELLED" : !(ACTIVE as readonly string[]).includes(appointment.status)) return { skip: "Rendez-vous modifié entre-temps" };
  let moved = false;
  if (!cancelled && appointment.rescheduledFromId) {
    const [previous] = await tx.select({ status: appointments.status }).from(appointments).where(eq(appointments.id, appointment.rescheduledFromId));
    moved = previous?.status === "RESCHEDULED";
  }
  return { ...person, message: { type: "APPOINTMENT_CONFIRMATION", news: cancelled ? "cancelled" : moved ? "moved" : "booked", ...details } };
}

async function close(tx: Transaction, followup: Claimed, outcome: { status: "SENT" | "SKIPPED" | "FAILED"; error?: string }, now: Date) {
  let messageId: string | null = null;
  if (outcome.status === "SENT" && followup.conversationId) {
    // The team reads it in the thread, next to what was said.
    const [note] = await tx
      .insert(messages)
      .values({
        organizationId: followup.organizationId,
        conversationId: followup.conversationId,
        direction: "OUTBOUND",
        authorType: "SYSTEM",
        body: `Email envoyé : ${EVENT_LABELS[followup.automationType].toLowerCase()}.`,
        status: "SENT",
        createdAt: now,
        sentAt: now,
      })
      .returning({ id: messages.id });
    messageId = note!.id;
  }
  await tx
    .update(followups)
    .set({
      status: outcome.status,
      messageId,
      processedAt: now,
      updatedAt: now,
      ...(outcome.status === "SKIPPED" ? { cancelledReason: outcome.error } : { lastError: outcome.error ?? null }),
    })
    .where(eq(followups.id, followup.id));
  if (followup.campaignId) {
    await tx
      .update(campaignRecipients)
      .set({ status: outcome.status, error: outcome.error ?? null, ...(outcome.status === "SENT" ? { sentAt: now } : {}) })
      .where(and(eq(campaignRecipients.campaignId, followup.campaignId), eq(campaignRecipients.leadId, followup.leadId), eq(campaignRecipients.status, "PENDING")));
  }
  if (outcome.status === "SENT") {
    await recordEvent(tx, { organizationId: followup.organizationId, type: "FOLLOWUP_SENT", message: `Automatic email sent: ${followup.automationType}`, entityType: "followup", entityId: followup.id });
  }
}

async function deliver(org: Tenant, followup: Claimed, now: Date): Promise<"SENT" | "SKIPPED" | "FAILED" | "RETRY"> {
  const { establishment, prepared } = await withTenant(org.id, async (tx) => ({
    establishment: await loadEstablishment(tx, org.id),
    prepared: await prepare(tx, followup, now),
  }));
  if ("skip" in prepared) {
    await withTenant(org.id, (tx) => close(tx, followup, { status: "SKIPPED", error: prepared.skip }, now));
    return "SKIPPED";
  }

  const type = followup.automationType;
  // A campaign is written by the team in one language: nothing around it changes language.
  const language = type === "REACTIVATION" ? messageLanguage(establishment.defaultLanguage) : messageLanguage(prepared.language, establishment.defaultLanguage);
  const personal = type === "APPOINTMENT_CONFIRMATION" || type === "APPOINTMENT_REMINDER";
  let unsubscribe: { page: string; oneClick: string } | null = null;
  if (!personal) {
    const token = generateToken();
    await withTenant(org.id, (tx) => tx.update(followups).set({ unsubscribeHash: sha256Hex(token) }).where(eq(followups.id, followup.id)));
    unsubscribe = { page: `${env().APP_URL}/desinscription?token=${token}`, oneClick: `${env().APP_URL}/api/unsubscribe?token=${token}` };
  }
  const email = renderMessage(composeMessage(prepared.message, { language, firstName: prepared.firstName, establishment }), {
    type,
    language,
    establishment,
    unsubscribeUrl: unsubscribe?.page ?? null,
  });

  const result = org.isDemo
    ? ({ ok: true } as const)
    : await sendEmail(prepared.to, email, {
        organizationId: org.id,
        fromName: establishment.name,
        replyTo: establishment.email ?? undefined,
        headers: unsubscribe ? { "List-Unsubscribe": `<${unsubscribe.oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined,
      });

  if (result.ok) {
    await withTenant(org.id, (tx) => close(tx, followup, { status: "SENT" }, now));
    return "SENT";
  }
  if (followup.attempts < MAX_ATTEMPTS) {
    await withTenant(org.id, (tx) =>
      tx
        .update(followups)
        .set({ status: "SCHEDULED", scheduledAt: new Date(now.getTime() + followup.attempts * 15 * MINUTE), lastError: result.error.slice(0, 300), updatedAt: now })
        .where(eq(followups.id, followup.id)),
    );
    return "RETRY";
  }
  await withTenant(org.id, (tx) => close(tx, followup, { status: "FAILED", error: result.error.slice(0, 300) }, now));
  return "FAILED";
}

async function marketingBudget(now: Date): Promise<number> {
  const [row] = await withSystem((tx) =>
    tx
      .select({ value: count() })
      .from(followups)
      .innerJoin(organizations, eq(organizations.id, followups.organizationId))
      .where(
        and(
          eq(followups.status, "SENT"),
          eq(followups.channel, "EMAIL"),
          inArray(followups.automationType, [...MARKETING]),
          gte(followups.processedAt, new Date(now.getTime() - DAY)),
          eq(organizations.isDemo, false),
        ),
      ),
  );
  return Math.max(0, DAILY_MARKETING_EMAILS - (row?.value ?? 0));
}

// ─── Results ────────────────────────────────────────────────────────────────

const CREDIT = {
  NO_SHOW_RECOVERY: { attributionType: "NO_SHOW_RECOVERED", revenueSource: "NO_SHOW_FLOW" },
  REACTIVATION: { attributionType: "CLIENT_REACTIVATED", revenueSource: "REACTIVATION_CAMPAIGN" },
  LEAD_RECOVERY: { attributionType: "LEAD_RECOVERED", revenueSource: "LEAD_FOLLOWUP" },
} as const;

/** Bookings made within 30 days of a follow-up email are its result, once each. */
async function creditBookings(tx: Transaction, org: Tenant, now: Date) {
  const since = new Date(now.getTime() - ATTRIBUTION_WINDOW);
  const rows = await tx
    .select({ appointment: appointments, type: followups.automationType, campaignId: followups.campaignId })
    .from(appointments)
    .innerJoin(
      followups,
      and(
        eq(followups.leadId, appointments.leadId),
        eq(followups.status, "SENT"),
        eq(followups.channel, "EMAIL"),
        inArray(followups.automationType, ["NO_SHOW_RECOVERY", "REACTIVATION", "LEAD_RECOVERY"]),
        lte(followups.processedAt, appointments.createdAt),
        gte(followups.processedAt, sql`${appointments.createdAt} - interval '30 days'`),
      ),
    )
    .where(
      and(
        eq(appointments.organizationId, org.id),
        inArray(appointments.status, [...ACTIVE]),
        gte(appointments.createdAt, since),
        // A visit moved to another day was not won by the message.
        or(
          isNull(appointments.rescheduledFromId),
          exists(tx.select({ one: sql`1` }).from(later).where(and(eq(later.id, appointments.rescheduledFromId), eq(later.status, "NO_SHOW")))),
        ),
      ),
    )
    .orderBy(desc(followups.processedAt));

  const order = ["NO_SHOW_RECOVERY", "REACTIVATION", "LEAD_RECOVERY"];
  const best = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const current = best.get(row.appointment.id);
    if (!current || order.indexOf(row.type) < order.indexOf(current.type)) best.set(row.appointment.id, row);
  }
  for (const { appointment, type, campaignId } of best.values()) {
    if (campaignId) {
      await tx
        .update(campaignRecipients)
        .set({ status: "BOOKED", bookedAppointmentId: appointment.id })
        .where(and(eq(campaignRecipients.campaignId, campaignId), eq(campaignRecipients.leadId, appointment.leadId), eq(campaignRecipients.status, "SENT")));
    }
    if (appointment.priceCents === null) continue;
    await tx
      .insert(revenueAttributions)
      .values({
        organizationId: org.id,
        leadId: appointment.leadId,
        appointmentId: appointment.id,
        ...CREDIT[type as keyof typeof CREDIT],
        amountCents: appointment.priceCents,
        currency: appointment.currency,
        attributedAt: appointment.createdAt,
      })
      .onConflictDoNothing({ target: revenueAttributions.appointmentId });
  }
}

async function completeCampaigns(tx: Transaction, org: Tenant, now: Date) {
  const finished = await tx
    .update(campaigns)
    .set({ status: "COMPLETED", completedAt: now, updatedAt: now })
    .where(
      and(
        eq(campaigns.organizationId, org.id),
        eq(campaigns.status, "RUNNING"),
        eq(campaigns.channel, "EMAIL"),
        notExists(tx.select({ one: sql`1` }).from(followups).where(and(eq(followups.campaignId, campaigns.id), inArray(followups.status, ["SCHEDULED", "PROCESSING"])))),
      ),
    )
    .returning({ id: campaigns.id, name: campaigns.name });
  for (const campaign of finished) {
    const [sent] = await tx
      .select({ value: count() })
      .from(campaignRecipients)
      .where(and(eq(campaignRecipients.campaignId, campaign.id), isNotNull(campaignRecipients.sentAt)));
    await notify(tx, {
      organizationId: org.id,
      type: "CAMPAIGN_COMPLETED",
      title: `Campagne terminée : ${campaign.name}`,
      body: `${sent?.value ?? 0} email(s) envoyé(s).`,
      linkUrl: "/reactivation",
      entityType: "campaign",
      entityId: campaign.id,
      recipients: "managers",
    });
  }
}

// ─── Passes ─────────────────────────────────────────────────────────────────

export interface PassResult {
  planned: number;
  sent: number;
  skipped: number;
  failed: number;
}

/** One pass for one establishment: plan, send what is due, record results. */
export async function runAutomations(organizationId: string, now = new Date(), deadline = Date.now() + 40_000): Promise<PassResult> {
  const result: PassResult = { planned: 0, sent: 0, skipped: 0, failed: 0 };
  const org = await withTenant(organizationId, async (tx) => {
    const [row] = await tx
      .select({ id: organizations.id, timezone: organizations.timezone, isDemo: organizations.isDemo, status: organizations.status })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    if (!row || row.status !== "ACTIVE") return null;
    await creditBookings(tx, row, now);
    result.planned = await planAutomations(tx, row, now);
    return row;
  });
  if (!org) return result;

  let budget = org.isDemo ? Number.MAX_SAFE_INTEGER : await marketingBudget(now);
  while (Date.now() < deadline) {
    const batch = await withTenant(org.id, (tx) => claimDue(tx, org.id, budget, now));
    if (batch.length === 0) break;
    for (const followup of batch) {
      const outcome = await deliver(org, followup, now).catch(async (error: unknown) => {
        logger.error("Automatic email failed", { err: error, followupId: followup.id });
        await withTenant(org.id, (tx) => close(tx, followup, { status: "FAILED", error: "Erreur interne" }, now));
        return "FAILED" as const;
      });
      if (outcome === "SENT") {
        result.sent += 1;
        if (MARKETING.includes(followup.automationType)) budget -= 1;
      } else if (outcome === "SKIPPED") result.skipped += 1;
      else if (outcome === "FAILED") result.failed += 1;
    }
  }
  await withTenant(org.id, (tx) => completeCampaigns(tx, org, now));
  // The team's own agenda follows: same moments, same passes.
  await sendCalendarInvites(org.id, now).catch((error: unknown) => logger.error("Calendar invitations failed", { err: error, organizationId: org.id }));
  return result;
}

/** Every real establishment with something to do. Demonstrations run only for their own visitor. */
export async function runAllAutomations(now = new Date(), budgetMs = 45_000): Promise<PassResult & { establishments: number }> {
  const deadline = Date.now() + budgetMs;
  const due = await withSystem((tx) =>
    tx
      .select({ id: organizations.id })
      .from(organizations)
      .where(
        and(
          eq(organizations.status, "ACTIVE"),
          eq(organizations.isDemo, false),
          or(
            exists(tx.select({ one: sql`1` }).from(automations).where(and(eq(automations.organizationId, organizations.id), eq(automations.isEnabled, true), ne(automations.type, "REACTIVATION")))),
            exists(tx.select({ one: sql`1` }).from(followups).where(and(eq(followups.organizationId, organizations.id), eq(followups.status, "SCHEDULED"), lte(followups.scheduledAt, now)))),
            exists(tx.select({ one: sql`1` }).from(calendarFeeds).where(and(eq(calendarFeeds.organizationId, organizations.id), isNotNull(calendarFeeds.inviteUserId)))),
          ),
        ),
      )
      .orderBy(sql`random()`),
  );
  const total = { establishments: 0, planned: 0, sent: 0, skipped: 0, failed: 0 };
  for (const { id } of due) {
    if (Date.now() >= deadline) break;
    try {
      const pass = await runAutomations(id, now, deadline);
      total.establishments += 1;
      total.planned += pass.planned;
      total.sent += pass.sent;
      total.skipped += pass.skipped;
      total.failed += pass.failed;
    } catch (error) {
      // One establishment's problem never holds back the others.
      logger.error("Automation pass failed", { err: error, organizationId: id });
    }
  }
  return total;
}
