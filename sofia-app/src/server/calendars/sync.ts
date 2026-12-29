import "server-only";

import { and, eq, gt, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";

import type { BusyInterval } from "@/lib/appointments";
import { calendarErrorMessage } from "@/lib/calendars";
import type { DateRange } from "@/lib/dashboard";
import { withTenant, type Transaction } from "@/server/db/context";
import { appointments, calendarBusy, calendarLinks, organizations } from "@/server/db/schema";
import { recordEvent } from "@/server/observability/audit";
import { logger } from "@/server/observability/logger";
import { decryptSecret, sha256Hex } from "@/server/security/crypto";
import { notify } from "@/server/services/notifications";

import { CalendarError, type CalendarErrorCode } from "./errors";
import { fetchCalendar } from "./fetch";
import { readBusy, type ExternalBusy } from "./ics";

/*
 * Keeping up with the other agendas. Nothing runs in the background: they
 * are read when someone needs to know, just before a slot is offered and
 * again just before it is booked. The rule: an agenda that could not be read
 * lately is never taken for a free one. SOFIA then leaves the booking to the
 * team, who is told which agenda to look at.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** How old a reading may be before the agenda is read again. */
export const FRESH_FOR = {
  /** To propose slots, or show the week. */
  look: 2 * MINUTE,
  /** To write an appointment. */
  book: 20_000,
  /** Asked by a person: always read. */
  now: 0,
} as const;
/** A reading older than this is worth nothing when the agenda stops answering. */
const TRUSTED_FOR = 5 * MINUTE;
/** An agenda that does not answer is left alone for a while: nobody waits for it at every message. */
const RETRY_AFTER = MINUTE;
const ALERT_EVERY = DAY;

const PAST_DAYS = 7;
/** Twice as far as SOFIA books. */
const AHEAD_DAYS = 190;
/** A day off noted from morning to evening is one too. */
const WHOLE_DAY = 20 * 60 * MINUTE;

export const readingWindow = (now = new Date()) => ({ from: new Date(now.getTime() - PAST_DAYS * DAY), to: new Date(now.getTime() + AHEAD_DAYS * DAY) });

type Link = typeof calendarLinks.$inferSelect;

export interface CalendarsReading {
  linked: number;
  /** Agendas nobody can vouch for right now. */
  unreadable: Array<{ id: string; label: string }>;
}

/** Copies of the platform's own appointments, at the hour the platform knows, are not someone else's. */
async function dropOwnCopies(tx: Transaction, organizationId: string, busy: ExternalBusy[]) {
  const ids = [...new Set(busy.flatMap((entry) => entry.sofiaUid ?? []))];
  if (ids.length === 0) return busy;
  const eventId = sql<string>`coalesce(${appointments.externalEventId}, ${appointments.id}::text)`;
  const known = new Set<string>();
  for (let index = 0; index < ids.length; index += 1000) {
    const rows = await tx
      .select({ eventId, startsAt: appointments.startsAt, endsAt: appointments.endsAt })
      .from(appointments)
      .where(and(eq(appointments.organizationId, organizationId), inArray(eventId, ids.slice(index, index + 1000))));
    for (const row of rows) known.add(`${row.eventId}/${row.startsAt.getTime()}/${row.endsAt.getTime()}`);
  }
  return busy.filter((entry) => !known.has(`${entry.sofiaUid}/${entry.startsAt.getTime()}/${entry.endsAt.getTime()}`));
}

/** Keeps what a reading said. Written only when it differs from the previous one. */
export async function storeReading(tx: Transaction, link: Pick<Link, "id" | "organizationId">, readings: ExternalBusy[], startedAt: Date) {
  const [current] = await tx.select({ readAt: calendarLinks.readAt, busyHash: calendarLinks.busyHash }).from(calendarLinks).where(eq(calendarLinks.id, link.id)).for("update");
  // Unlinked meanwhile, or read by someone else after this reading began.
  if (!current || (current.readAt && current.readAt > startedAt)) return;
  const busy = await dropOwnCopies(tx, link.organizationId, readings);
  const rows = busy.map((entry) => ({ startsAt: entry.startsAt, endsAt: entry.endsAt, wholeDay: entry.allDay || entry.endsAt.getTime() - entry.startsAt.getTime() >= WHOLE_DAY }));
  const busyHash = sha256Hex(JSON.stringify(rows));
  if (busyHash !== current.busyHash) {
    await tx.delete(calendarBusy).where(eq(calendarBusy.linkId, link.id));
    for (let index = 0; index < rows.length; index += 2000) {
      await tx.insert(calendarBusy).values(rows.slice(index, index + 2000).map((row) => ({ ...row, organizationId: link.organizationId, linkId: link.id })));
    }
  }
  await tx.update(calendarLinks).set({ readAt: startedAt, busyHash, lastError: null, lastErrorAt: null }).where(eq(calendarLinks.id, link.id));
}

const isTrusted = (readAt: Date | null, now: number) => readAt !== null && now - readAt.getTime() <= TRUSTED_FOR;

async function recordFailure(link: Link, code: CalendarErrorCode, detail: string, now: Date) {
  await withTenant(link.organizationId, async (tx) => {
    await tx.update(calendarLinks).set({ lastError: code, lastErrorAt: now }).where(eq(calendarLinks.id, link.id));
    if (isTrusted(link.readAt, now.getTime())) return;
    // One alert a day, however many customers write meanwhile.
    const [alerted] = await tx
      .update(calendarLinks)
      .set({ alertedAt: now })
      .where(and(eq(calendarLinks.id, link.id), or(isNull(calendarLinks.alertedAt), lt(calendarLinks.alertedAt, new Date(now.getTime() - ALERT_EVERY)))))
      .returning({ id: calendarLinks.id });
    if (!alerted) return;
    await notify(tx, {
      organizationId: link.organizationId,
      type: "INTEGRATION_ERROR",
      title: `SOFIA ne peut plus lire l'agenda « ${link.label} »`,
      body: `${calendarErrorMessage(code)} En attendant, elle ne réserve plus seule : elle vous transmet les demandes.`,
      linkUrl: "/settings/calendars",
      recipients: "managers",
    });
    await recordEvent(tx, {
      organizationId: link.organizationId,
      type: "INTEGRATION_ERROR",
      level: "WARN",
      message: `Linked calendar unreadable: ${code}`,
      entityType: "calendar_link",
      entityId: link.id,
      details: { code, detail, software: link.software },
    });
  });
}

/** Reads one agenda. True when what the platform knows of it can be trusted. */
async function refreshLink(link: Link, timeZone: string, budgetMs: number): Promise<boolean> {
  const startedAt = new Date();
  try {
    const file = await fetchCalendar(decryptSecret(link.addressEncrypted), budgetMs);
    const busy = readBusy(file, readingWindow(startedAt), timeZone);
    await withTenant(link.organizationId, (tx) => storeReading(tx, link, busy, startedAt));
    return true;
  } catch (error) {
    const known = error instanceof CalendarError;
    if (!known) logger.error("Linked calendar could not be processed", { err: error, organizationId: link.organizationId, linkId: link.id });
    await recordFailure(link, known ? error.code : "unreachable", known ? error.message : "Internal error", new Date());
    return isTrusted(link.readAt, Date.now());
  }
}

/**
 * Reads the linked agendas whose last reading is older than `maxAgeMs`, all
 * at once, outside any transaction. Never throws because of an agenda: those
 * that cannot be trusted are returned.
 */
export async function refreshCalendars(organizationId: string, maxAgeMs: number, budgetMs = 7_000): Promise<CalendarsReading> {
  const { links, timeZone } = await withTenant(organizationId, async (tx) => ({
    links: await tx.select().from(calendarLinks).where(eq(calendarLinks.organizationId, organizationId)),
    timeZone: (await tx.select({ value: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId)).limit(1))[0]?.value ?? "Europe/Paris",
  }));
  const now = Date.now();
  const trusted = await Promise.all(
    links.map((link) => {
      if (link.readAt && now - link.readAt.getTime() < maxAgeMs) return true;
      if (maxAgeMs > 0 && link.lastErrorAt && now - link.lastErrorAt.getTime() < RETRY_AFTER) return isTrusted(link.readAt, now);
      return refreshLink(link, timeZone, budgetMs);
    }),
  );
  return { linked: links.length, unreadable: links.filter((_, index) => !trusted[index]).map(({ id, label }) => ({ id, label })) };
}

/** When the linked agendas are taken, as last read. */
export async function loadExternalBusy(tx: Transaction, organizationId: string, range: DateRange): Promise<Array<BusyInterval & { wholeDay: boolean; label: string }>> {
  const rows = await tx
    .select({ startsAt: calendarBusy.startsAt, endsAt: calendarBusy.endsAt, wholeDay: calendarBusy.wholeDay, practitionerId: calendarLinks.practitionerId, label: calendarLinks.label })
    .from(calendarBusy)
    .innerJoin(calendarLinks, eq(calendarLinks.id, calendarBusy.linkId))
    .where(and(eq(calendarBusy.organizationId, organizationId), lt(calendarBusy.startsAt, range.to), gt(calendarBusy.endsAt, range.from)));
  return rows.map((row) => ({ ...row, external: true, everyone: row.wholeDay && row.practitionerId === null }));
}

/** Agendas whose last reading failed: the team sees it where it books. */
export async function listFailingCalendars(tx: Transaction, organizationId: string) {
  return tx
    .select({ id: calendarLinks.id, label: calendarLinks.label })
    .from(calendarLinks)
    .where(and(eq(calendarLinks.organizationId, organizationId), gte(calendarLinks.lastErrorAt, sql`coalesce(${calendarLinks.readAt}, '-infinity'::timestamptz)`)));
}
