import "server-only";

import { and, asc, count, desc, eq, gte, lt, ne, notInArray, sql } from "drizzle-orm";

import { clockToMinutes } from "@/lib/appointments";
import type { LeadSource } from "@/lib/crm";
import type { DateRange } from "@/lib/dashboard";
import type { Transaction } from "@/server/db/context";
import { appointments, businessHours, leads, messages, practitioners, services } from "@/server/db/schema";

/*
 * Analytics (specification §12): where the activity comes from. Breakdowns
 * count appointments at the date they take place, and only what was honoured
 * as revenue.
 */

export interface BreakdownRow {
  id: string | null;
  name: string | null;
  appointments: number;
  honoured: number;
  noShows: number;
  revenueCents: number;
}

const measures = {
  appointments: count(),
  honoured: sql<number>`count(*) filter (where ${appointments.status} = 'COMPLETED')`.mapWith(Number),
  noShows: sql<number>`count(*) filter (where ${appointments.status} = 'NO_SHOW')`.mapWith(Number),
  revenueCents: sql<number>`coalesce(sum(${appointments.priceCents}) filter (where ${appointments.status} = 'COMPLETED'), 0)`.mapWith(Number),
};

const held = (organizationId: string, range: DateRange) =>
  and(
    eq(appointments.organizationId, organizationId),
    gte(appointments.startsAt, range.from),
    lt(appointments.startsAt, range.to),
    notInArray(appointments.status, ["CANCELLED", "RESCHEDULED"]),
  );

export async function getServiceBreakdown(tx: Transaction, organizationId: string, range: DateRange): Promise<BreakdownRow[]> {
  return tx
    .select({ id: services.id, name: services.name, ...measures })
    .from(appointments)
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(held(organizationId, range))
    .groupBy(services.id, services.name)
    .orderBy(desc(measures.revenueCents), desc(measures.appointments), asc(services.name));
}

export async function getPractitionerBreakdown(tx: Transaction, organizationId: string, range: DateRange): Promise<BreakdownRow[]> {
  return tx
    .select({ id: practitioners.id, name: practitioners.name, ...measures })
    .from(appointments)
    .leftJoin(practitioners, eq(practitioners.id, appointments.practitionerId))
    .where(held(organizationId, range))
    .groupBy(practitioners.id, practitioners.name)
    .orderBy(desc(measures.revenueCents), desc(measures.appointments), asc(practitioners.name));
}

export interface SourceRow {
  source: LeadSource;
  leads: number;
  booked: number;
}

/** New contacts of the period by origin, and how many booked since. The imported client file is not an origin. */
export async function getSourceBreakdown(tx: Transaction, organizationId: string, range: DateRange): Promise<SourceRow[]> {
  const total = count();
  return tx
    .select({
      source: leads.source,
      leads: total,
      booked: sql<number>`count(*) filter (where exists (select 1 from ${appointments} as a where a.lead_id = "leads"."id"))`.mapWith(Number),
    })
    .from(leads)
    .where(and(eq(leads.organizationId, organizationId), gte(leads.createdAt, range.from), lt(leads.createdAt, range.to), ne(leads.source, "IMPORT")))
    .groupBy(leads.source)
    .orderBy(desc(total), asc(leads.source));
}

export interface MessageHours {
  /** [ISO weekday 1-7][hour 0-23]: messages received. */
  grid: number[][];
  total: number;
  /** Received while the establishment is closed; null when opening hours are not set. */
  outsideHours: number | null;
}

/** When customers write, and how often nobody would have been there to answer. */
export async function getMessageHours(tx: Transaction, organizationId: string, range: DateRange, timeZone: string): Promise<MessageHours> {
  const local = sql`(${messages.createdAt} at time zone ${timeZone})`;
  const result = await tx.execute<{ weekday: number; half: number; value: number }>(sql`
    select weekday, half, count(*)::int as value from (
      select extract(isodow from ${local})::int as weekday,
        (extract(hour from ${local}) * 2 + floor(extract(minute from ${local}) / 30))::int as half
      from ${messages}
      where ${messages.organizationId} = ${organizationId} and ${messages.direction} = 'INBOUND'
        and ${messages.createdAt} >= ${range.from} and ${messages.createdAt} < ${range.to}
    ) as received
    group by weekday, half
  `);
  const hours = await tx.select().from(businessHours).where(eq(businessHours.organizationId, organizationId));
  const grid = Array.from({ length: 8 }, () => Array.from({ length: 24 }, () => 0));
  let total = 0;
  let outside = 0;
  for (const row of result.rows) {
    grid[row.weekday]![Math.floor(row.half / 2)]! += row.value;
    total += row.value;
    const minute = row.half * 30;
    const open = hours.some((entry) => entry.dayOfWeek === row.weekday && clockToMinutes(entry.opensAt) <= minute && minute < clockToMinutes(entry.closesAt));
    if (!open) outside += row.value;
  }
  return { grid, total, outsideHours: hours.length ? outside : null };
}
