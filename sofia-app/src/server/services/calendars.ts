import "server-only";

import { and, asc, count, eq, isNotNull } from "drizzle-orm";

import { CALENDAR_GUIDES, calendarErrorMessage, linkErrorMessage, type CalendarSoftware } from "@/lib/calendars";
import type { CalendarLinkInput } from "@/lib/validation/calendars";
import type { TenantContext } from "@/server/auth/context";
import { CalendarError } from "@/server/calendars/errors";
import { calendarAddress, fetchCalendar } from "@/server/calendars/fetch";
import { readBusy, type ExternalBusy } from "@/server/calendars/ics";
import { FRESH_FOR, readingWindow, refreshCalendars, storeReading, type CalendarsReading } from "@/server/calendars/sync";
import { withTenant, type Transaction } from "@/server/db/context";
import { calendarFeeds, calendarLinks, memberships, practitioners, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError, isUniqueViolation } from "@/server/errors";
import { recordAudit } from "@/server/observability/audit";
import { decryptSecret, encryptSecret, generateToken, sha256Hex } from "@/server/security/crypto";
import { consumeRateLimit, formatRetryAfter } from "@/server/security/rate-limit";
import type { RequestMeta } from "@/server/security/request";

import { requirePermission } from "./guards";

/*
 * The establishment's other agendas, team side: linking one, watching over
 * it, and sending it the platform's appointments. The work itself is in
 * server/calendars.
 */

export const MAX_CALENDAR_LINKS = 12;

const MANAGERS_ONLY = "Seuls les propriétaires et administrateurs peuvent relier un agenda.";
const NOT_IN_DEMO = "Dans la démo, aucun vrai agenda n'est relié. Avec votre abonnement, vous reliez le vôtre ici.";

function requireManager(ctx: TenantContext) {
  requirePermission(ctx.can("integrations:manage"), MANAGERS_ONLY);
  if (ctx.organization.isDemo) throw new AppError("CONFLICT", NOT_IN_DEMO);
}

// ─── Agendas SOFIA reads ────────────────────────────────────────────────────

export interface LinkedCalendar {
  id: string;
  label: string;
  software: CalendarSoftware;
  practitionerName: string | null;
  host: string;
  readAt: Date | null;
  /** In words, when the last reading failed. */
  problem: string | null;
}

export async function listLinkedCalendars(tx: Transaction, organizationId: string): Promise<LinkedCalendar[]> {
  const rows = await tx
    .select({ link: calendarLinks, practitionerName: practitioners.name })
    .from(calendarLinks)
    .leftJoin(practitioners, eq(practitioners.id, calendarLinks.practitionerId))
    .where(eq(calendarLinks.organizationId, organizationId))
    .orderBy(asc(calendarLinks.createdAt));
  return rows.map(({ link, practitionerName }) => ({
    id: link.id,
    label: link.label,
    software: link.software as CalendarSoftware,
    practitionerName,
    host: link.host,
    readAt: link.readAt,
    problem: link.lastError ? calendarErrorMessage(link.lastError) : null,
  }));
}

/** Reads the agenda first, then keeps its address: what is linked has worked at least once. */
export async function linkCalendar(ctx: TenantContext, input: CalendarLinkInput, meta: RequestMeta): Promise<{ label: string; upcoming: number }> {
  requireManager(ctx);
  const organizationId = ctx.organization.id;
  const limit = await consumeRateLimit("calendarLinksByOrganization", organizationId);
  if (!limit.allowed) throw new AppError("RATE_LIMITED", `Trop d'essais. Réessayez dans ${formatRetryAfter(limit.retryAfterSeconds)}.`);

  const startedAt = new Date();
  let address: URL;
  let busy: ExternalBusy[];
  try {
    address = calendarAddress(input.address);
    busy = readBusy(await fetchCalendar(address.toString(), 15_000), readingWindow(startedAt), ctx.organization.timezone);
  } catch (error) {
    if (!(error instanceof CalendarError)) throw error;
    const message = linkErrorMessage(error.code, input.address);
    throw new AppError("VALIDATION", message, { fieldErrors: { address: [message] }, cause: error });
  }
  // Our own feed read back: nothing to learn from it.
  if (address.origin === new URL(env().APP_URL).origin) throw new AppError("VALIDATION", "C'est le lien de SOFIA elle-même. Collez celui de votre agenda.", { fieldErrors: { address: ["Collez le lien de votre agenda, pas celui de SOFIA."] } });

  const software = CALENDAR_GUIDES[input.software].name;
  let label = input.software === "other" ? address.hostname : software;
  try {
    await withTenant(organizationId, async (tx) => {
      const [existing] = await tx.select({ value: count() }).from(calendarLinks).where(eq(calendarLinks.organizationId, organizationId));
      if ((existing?.value ?? 0) >= MAX_CALENDAR_LINKS) throw new AppError("CONFLICT", `Vous avez déjà relié ${MAX_CALENDAR_LINKS} agendas. Retirez-en un avant d'en ajouter.`);
      if (input.practitionerId) {
        const [person] = await tx
          .select({ name: practitioners.name })
          .from(practitioners)
          .where(and(eq(practitioners.organizationId, organizationId), eq(practitioners.id, input.practitionerId)))
          .limit(1);
        if (!person) throw new AppError("VALIDATION", "Cette personne n'est plus dans l'équipe.", { fieldErrors: { practitionerId: ["Choisissez de nouveau."] } });
        label = `${label} · ${person.name}`;
      }
      const [link] = await tx
        .insert(calendarLinks)
        .values({
          organizationId,
          practitionerId: input.practitionerId,
          software: input.software,
          label,
          addressEncrypted: encryptSecret(address.toString()),
          addressHash: sha256Hex(address.toString()),
          host: address.hostname,
          createdByUserId: ctx.user.id,
        })
        .returning({ id: calendarLinks.id, organizationId: calendarLinks.organizationId });
      await storeReading(tx, link!, busy, startedAt);
      await recordAudit(tx, {
        organizationId,
        actorType: "USER",
        actorUserId: ctx.user.id,
        action: "calendar.linked",
        entityType: "calendar_link",
        entityId: link!.id,
        metadata: { software: input.software, host: address.hostname, practitionerId: input.practitionerId },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });
  } catch (error) {
    if (isUniqueViolation(error, "calendar_links_organization_address_unique")) throw new AppError("CONFLICT", "Cet agenda est déjà relié.", { fieldErrors: { address: ["Cet agenda est déjà relié."] } });
    throw error;
  }
  return { label, upcoming: busy.filter((entry) => entry.endsAt > startedAt).length };
}

export async function unlinkCalendar(ctx: TenantContext, linkId: string, meta: RequestMeta): Promise<void> {
  requireManager(ctx);
  const organizationId = ctx.organization.id;
  await withTenant(organizationId, async (tx) => {
    const [removed] = await tx
      .delete(calendarLinks)
      .where(and(eq(calendarLinks.organizationId, organizationId), eq(calendarLinks.id, linkId)))
      .returning({ software: calendarLinks.software, host: calendarLinks.host });
    if (!removed) return;
    await recordAudit(tx, {
      organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "calendar.unlinked",
      entityType: "calendar_link",
      entityId: linkId,
      metadata: removed,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });
}

/** "Vérifier maintenant". */
export async function recheckCalendars(ctx: TenantContext): Promise<CalendarsReading> {
  requireManager(ctx);
  const limit = await consumeRateLimit("calendarLinksByOrganization", ctx.organization.id);
  if (!limit.allowed) throw new AppError("RATE_LIMITED", `Trop d'essais. Réessayez dans ${formatRetryAfter(limit.retryAfterSeconds)}.`);
  return refreshCalendars(ctx.organization.id, FRESH_FOR.now, 12_000);
}

// ─── Sending the appointments to them ───────────────────────────────────────

export interface OutgoingCalendar {
  /** Secret address to subscribe to, once created. */
  feedUrl: string | null;
  feedReadAt: Date | null;
  inviteUserId: string | null;
  /** Members whose address is confirmed. */
  members: Array<{ id: string; name: string; email: string }>;
}

const feedUrl = (token: string) => `${env().APP_URL}/api/calendar/${token}.ics`;

const confirmedMembers = (tx: Transaction, organizationId: string) =>
  tx
    .select({ id: users.id, name: users.name, email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, organizationId), isNotNull(users.emailVerifiedAt)))
    .orderBy(asc(users.name));

/** The secret address is only read for those who may hand it out. */
export async function getOutgoingCalendar(tx: Transaction, ctx: Pick<TenantContext, "organization" | "can">): Promise<OutgoingCalendar> {
  const organizationId = ctx.organization.id;
  const [feed] = await tx.select().from(calendarFeeds).where(eq(calendarFeeds.organizationId, organizationId)).limit(1);
  const members = await confirmedMembers(tx, organizationId);
  return {
    feedUrl: feed?.tokenEncrypted && ctx.can("integrations:manage") ? feedUrl(decryptSecret(feed.tokenEncrypted)) : null,
    feedReadAt: feed?.lastFetchedAt ?? null,
    inviteUserId: members.some((member) => member.id === feed?.inviteUserId) ? feed!.inviteUserId : null,
    members,
  };
}

/** Creates the address, or replaces it: the previous one stops working at once. NULL switches it off. */
export async function setCalendarFeed(ctx: TenantContext, on: boolean, meta: RequestMeta): Promise<void> {
  requireManager(ctx);
  const organizationId = ctx.organization.id;
  const token = on ? generateToken() : null;
  const values = { tokenEncrypted: token && encryptSecret(token), tokenHash: token && sha256Hex(token), lastFetchedAt: null };
  await withTenant(organizationId, async (tx) => {
    await tx.insert(calendarFeeds).values({ organizationId, ...values }).onConflictDoUpdate({ target: calendarFeeds.organizationId, set: { ...values, updatedAt: new Date() } });
    await recordAudit(tx, {
      organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: on ? "calendar.feed_created" : "calendar.feed_removed",
      entityType: "organization",
      entityId: organizationId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });
}

/** Who receives each appointment as an invitation: a member of the team whose address is confirmed, or nobody. */
export async function setCalendarInvites(ctx: TenantContext, userId: string | null, meta: RequestMeta, now = new Date()): Promise<string | null> {
  requireManager(ctx);
  const organizationId = ctx.organization.id;
  return withTenant(organizationId, async (tx) => {
    const member = userId ? (await confirmedMembers(tx, organizationId)).find((candidate) => candidate.id === userId) : null;
    if (userId && !member) throw new AppError("VALIDATION", "Cette personne doit d'abord confirmer son adresse email.");
    const values = { inviteUserId: member?.id ?? null, inviteSince: member ? now : null };
    await tx.insert(calendarFeeds).values({ organizationId, ...values }).onConflictDoUpdate({ target: calendarFeeds.organizationId, set: { ...values, updatedAt: now } });
    await recordAudit(tx, {
      organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: member ? "calendar.invites_enabled" : "calendar.invites_disabled",
      entityType: "organization",
      entityId: organizationId,
      metadata: { recipientUserId: member?.id ?? null },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return member?.email ?? null;
  });
}
