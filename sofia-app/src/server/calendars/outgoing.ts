import "server-only";

import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { leadDisplayName } from "@/lib/crm";
import { formatDateTime } from "@/lib/format";
import { isoDayInZone } from "@/lib/knowledge-dates";
import { formatPhone } from "@/lib/phone";
import { withSystem, withTenant, type Transaction } from "@/server/db/context";
import { appointments, calendarFeeds, calendarInvites, leads, memberships, organizations, practitioners, services, users } from "@/server/db/schema";
import { calendarInvitationEmail, sendEmail } from "@/server/email";
import { env } from "@/server/env";
import { logger } from "@/server/observability/logger";
import { sha256Hex } from "@/server/security/crypto";

import { writeCalendar, type CalendarEvent } from "./write";

/*
 * The platform's appointments in the establishment's own agenda, two ways:
 *
 * - an invitation by email for each appointment made, moved or cancelled:
 *   it reaches Google, Outlook or Apple within a minute, and closes the hour
 *   there;
 * - a secret address to subscribe to, for software that reads one
 *   (Fresha, Treatwell…), as often as that software cares to.
 *
 * Health notes never leave the platform: both carry the service, who comes
 * and a link, nothing else.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ACTIVE = ["PENDING", "CONFIRMED"] as const;
const MAX_ATTEMPTS = 5;
const BATCH = 25;
/** A send interrupted half-way is tried again: the same event twice is still one event. */
const STUCK_AFTER = 10 * MINUTE;

const eventId = sql<string>`coalesce(${appointments.externalEventId}, ${appointments.id}::text)`;

const columns = {
  eventId,
  startsAt: appointments.startsAt,
  endsAt: appointments.endsAt,
  status: appointments.status,
  source: appointments.source,
  service: services.name,
  practitioner: practitioners.name,
  lead: { firstName: leads.firstName, lastName: leads.lastName, phone: leads.phone, email: leads.email, instagramHandle: leads.instagramHandle },
};

const selectAppointments = (tx: Transaction) =>
  tx
    .select(columns)
    .from(appointments)
    .innerJoin(leads, eq(leads.id, appointments.leadId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(practitioners, eq(practitioners.id, appointments.practitionerId));

type Row = Awaited<ReturnType<typeof selectAppointments>>[number];

const appointmentUrl = (startsAt: Date, timeZone: string) => `${env().APP_URL}/appointments?date=${isoDayInZone(startsAt, timeZone)}`;

function toEvent(row: Row, timeZone: string, sequence: number, who: string, details: Array<string | null>): CalendarEvent {
  const url = appointmentUrl(row.startsAt, timeZone);
  return {
    eventId: row.eventId,
    sequence,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    title: `${row.service ?? "Rendez-vous"} · ${who}`,
    description: [...details, row.practitioner && `Avec ${row.practitioner}`, row.source === "AI" ? "Pris par SOFIA" : null, `Pour le déplacer ou l'annuler : ${url}`].filter(Boolean).join("\n"),
    url,
    status: row.status === "PENDING" ? "TENTATIVE" : (ACTIVE as readonly string[]).includes(row.status) || row.status === "COMPLETED" ? "CONFIRMED" : "CANCELLED",
  };
}

// ─── The address to subscribe to ────────────────────────────────────────────

/** "<token>.ics" for the whole team, "<token>.<practitioner>.ics" for one person. */
const FEED = /^([A-Za-z0-9_-]{40,64})(?:\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))?(?:\.ics)?$/;

/** The feed behind a secret address, or null. First name and initial only: whoever has the address can read it. */
export async function readFeed(name: string, now = new Date()): Promise<string | null> {
  const [, token, practitionerId] = FEED.exec(name) ?? [];
  if (!token) return null;
  const [feed] = await withSystem((tx) =>
    tx
      .select({ organizationId: calendarFeeds.organizationId, name: organizations.name, timezone: organizations.timezone, lastFetchedAt: calendarFeeds.lastFetchedAt })
      .from(calendarFeeds)
      .innerJoin(organizations, eq(organizations.id, calendarFeeds.organizationId))
      .where(and(eq(calendarFeeds.tokenHash, sha256Hex(token)), eq(organizations.status, "ACTIVE")))
      .limit(1),
  );
  if (!feed) return null;
  const rows = await withTenant(feed.organizationId, async (tx) => {
    if (!feed.lastFetchedAt || now.getTime() - feed.lastFetchedAt.getTime() > MINUTE) {
      await tx.update(calendarFeeds).set({ lastFetchedAt: now }).where(eq(calendarFeeds.organizationId, feed.organizationId));
    }
    return selectAppointments(tx)
      .where(
        and(
          eq(appointments.organizationId, feed.organizationId),
          inArray(appointments.status, [...ACTIVE, "COMPLETED"]),
          // Booked without a name, it may be for her: her hour is kept.
          practitionerId ? or(eq(appointments.practitionerId, practitionerId), isNull(appointments.practitionerId)) : undefined,
          gt(appointments.endsAt, new Date(now.getTime() - 30 * DAY)),
          lt(appointments.startsAt, new Date(now.getTime() + 400 * DAY)),
        ),
      )
      .orderBy(asc(appointments.startsAt));
  });
  // A number that only grows, so that a moved event replaces the one already there.
  const sequence = Math.floor(now.getTime() / MINUTE) - 28_000_000;
  const events = rows.map((row) => toEvent(row, feed.timezone, sequence, [row.lead.firstName ?? "Cliente", row.lead.lastName && `${row.lead.lastName[0]}.`].filter(Boolean).join(" "), []));
  return writeCalendar({ name: `SOFIA · ${feed.name}`, events, now });
}

// ─── Invitations by email ───────────────────────────────────────────────────

interface Recipient {
  organizationName: string;
  timezone: string;
  userId: string;
  email: string;
  since: Date;
}

/** Who receives the invitations: still in the team, at an address they proved to be theirs. */
async function loadRecipient(tx: Transaction, organizationId: string): Promise<Recipient | null> {
  const [row] = await tx
    .select({ organizationName: organizations.name, timezone: organizations.timezone, userId: users.id, email: users.email, since: calendarFeeds.inviteSince, isDemo: organizations.isDemo })
    .from(calendarFeeds)
    .innerJoin(organizations, eq(organizations.id, calendarFeeds.organizationId))
    .innerJoin(users, eq(users.id, calendarFeeds.inviteUserId))
    .innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.organizationId, calendarFeeds.organizationId)))
    .where(and(eq(calendarFeeds.organizationId, organizationId), isNotNull(users.emailVerifiedAt)))
    .limit(1);
  if (!row || row.isDemo || !row.since) return null;
  return { ...row, since: row.since };
}

const stateOf = (row: Row) =>
  (ACTIVE as readonly string[]).includes(row.status) ? sha256Hex([row.startsAt.getTime(), row.endsAt.getTime(), row.status, row.service, row.practitioner, row.lead.firstName, row.lead.lastName, row.lead.phone].join("|")).slice(0, 32) : "CANCELLED";

interface Outgoing {
  row: Row;
  state: string;
  inviteId: string;
  sequence: number;
  /** The event is already in the person's agenda. */
  known: boolean;
}

/** What the person's agenda does not show yet, each change reserved for this pass. */
async function claim(tx: Transaction, organizationId: string, recipient: Recipient, now: Date): Promise<Outgoing[]> {
  const sent = tx.select({ eventId: calendarInvites.eventId }).from(calendarInvites).where(and(eq(calendarInvites.organizationId, organizationId), eq(calendarInvites.userId, recipient.userId)));
  const rows = await selectAppointments(tx)
    .where(
      and(
        eq(appointments.organizationId, organizationId),
        gt(appointments.endsAt, now),
        // The new slot speaks for the one it replaces.
        inArray(appointments.status, [...ACTIVE, "CANCELLED"]),
        or(gte(appointments.createdAt, recipient.since), inArray(eventId, sent)),
      ),
    )
    .orderBy(asc(appointments.createdAt));
  if (rows.length === 0) return [];
  const invites = new Map(
    (await tx.select().from(calendarInvites).where(and(eq(calendarInvites.organizationId, organizationId), eq(calendarInvites.userId, recipient.userId), inArray(calendarInvites.eventId, rows.map((row) => row.eventId))))).map((invite) => [
      invite.eventId,
      invite,
    ]),
  );
  // One event may have several lives (moved, then cancelled): the last one counts.
  const latest = new Map(rows.map((row) => [row.eventId, row]));
  const outgoing: Outgoing[] = [];
  for (const row of latest.values()) {
    if (outgoing.length === BATCH) break;
    const state = stateOf(row);
    const invite = invites.get(row.eventId);
    // Cancelled before the person ever saw it: nothing to say.
    if (invite ? invite.sentState === state : state === "CANCELLED") continue;
    if (invite && state === "CANCELLED" && invite.sentState === "") continue;
    if (invite?.pendingState === state && invite.attempts >= MAX_ATTEMPTS) continue;
    const [claimed] = await tx
      .insert(calendarInvites)
      .values({ organizationId, eventId: row.eventId, userId: recipient.userId, pendingState: state, attempts: 1, claimedAt: now })
      .onConflictDoUpdate({
        target: [calendarInvites.organizationId, calendarInvites.eventId, calendarInvites.userId],
        set: {
          pendingState: state,
          attempts: sql`case when ${calendarInvites.pendingState} = ${state} then ${calendarInvites.attempts} + 1 else 1 end`,
          sequence: sql`${calendarInvites.sequence} + 1`,
          claimedAt: now,
          updatedAt: now,
        },
        // Untouched since it was read above: another pass may have claimed it, or even delivered it, in between.
        setWhere: invite
          ? and(
              eq(calendarInvites.sequence, invite.sequence),
              eq(calendarInvites.sentState, invite.sentState),
              or(isNull(calendarInvites.claimedAt), lt(calendarInvites.claimedAt, new Date(now.getTime() - STUCK_AFTER))),
            )
          : sql`false`,
      })
      .returning({ id: calendarInvites.id, sequence: calendarInvites.sequence });
    if (claimed) outgoing.push({ row, state, inviteId: claimed.id, sequence: claimed.sequence, known: Boolean(invite?.sentState) });
  }
  return outgoing;
}

async function send(organizationId: string, recipient: Recipient, item: Outgoing, now: Date): Promise<boolean> {
  const { row } = item;
  const name = leadDisplayName(row.lead);
  const phone = row.lead.phone ? formatPhone(row.lead.phone) : null;
  const event = toEvent(row, recipient.timezone, item.sequence, name, [phone && phone !== name ? `Téléphone : ${phone}` : null]);
  const cancelled = event.status === "CANCELLED";
  // Gmail and Outlook send the person's answer to the organizer: it must accept mail.
  const content = writeCalendar({ name: recipient.organizationName, invitation: { organizer: env().CALENDAR_REPLY_TO, organizerName: `SOFIA · ${recipient.organizationName}`, attendee: recipient.email }, events: [event], now });
  const email = calendarInvitationEmail({
    news: cancelled ? "cancelled" : item.known ? "changed" : "booked",
    bySofia: row.source === "AI",
    title: event.title,
    when: formatDateTime(row.startsAt, { timeZone: recipient.timezone }),
    practitioner: row.practitioner,
    phone,
    url: event.url,
  });
  const result = await sendEmail(recipient.email, email, { organizationId, calendar: { method: cancelled ? "CANCEL" : "REQUEST", content } });
  await withTenant(organizationId, (tx) =>
    tx
      .update(calendarInvites)
      .set({ claimedAt: null, updatedAt: now, ...(result.ok ? { sentState: item.state, pendingState: null, attempts: 0 } : {}) })
      .where(eq(calendarInvites.id, item.inviteId)),
  );
  return result.ok;
}

/** Tells the chosen person's agenda what changed since the last pass. Safe to run as often as wanted. */
export async function sendCalendarInvites(organizationId: string, now = new Date()): Promise<number> {
  const { recipient, items } = await withTenant(organizationId, async (tx) => {
    const found = await loadRecipient(tx, organizationId);
    return { recipient: found, items: found ? await claim(tx, organizationId, found, now) : [] };
  });
  let sent = 0;
  for (const item of items) {
    try {
      if (await send(organizationId, recipient!, item, now)) sent += 1;
    } catch (error) {
      // Left reserved: tried again once the reservation expires.
      logger.error("Calendar invitation failed", { err: error, organizationId, inviteId: item.inviteId });
    }
  }
  return sent;
}
