import "server-only";

import { and, count, desc, eq, gt, gte, inArray, isNotNull, isNull, ne, notExists, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import {
  AUTOMATION_DELAYS,
  AUTOMATION_TYPES,
  automationConfig,
  CAMPAIGN_MAX_RECIPIENTS,
  CAMPAIGN_SEGMENTS,
  fillCampaignText,
  isAutomationType,
  mayContact,
  type AutomationType,
  type CampaignSegment,
} from "@/lib/automations";
import { leadDisplayName } from "@/lib/crm";
import type { TenantContext } from "@/server/auth/context";
import { enqueue, loadAutomationSettings, loadEstablishment } from "@/server/automations/engine";
import { composeMessage, messageLanguage, renderMessage, type CustomerMessage, type MessageContent } from "@/server/automations/messages";
import { withTenant, type Transaction } from "@/server/db/context";
import { appointments, automations, campaignRecipients, campaigns, followups, leads, leadStatusChanges } from "@/server/db/schema";
import { sendEmail } from "@/server/email";
import { AppError } from "@/server/errors";
import { recordAudit } from "@/server/observability/audit";
import type { RequestMeta } from "@/server/security/request";

import { requirePermission } from "./guards";
import { inactiveClientConditions } from "./leads";
import { INACTIVITY_OPTIONS, type InactivityDays } from "./reactivation";

const DAY = 24 * 60 * 60 * 1000;

const tenantOf = (ctx: TenantContext) => ({ id: ctx.organization.id, timezone: ctx.organization.timezone, isDemo: ctx.organization.isDemo });

/** Clients must be able to answer: by email, or by phone. */
const reachable = (establishment: { email: string | null; phone: string | null }) => Boolean(establishment.email || establishment.phone);

// ─── Settings page ──────────────────────────────────────────────────────────

function sampleMessage(type: AutomationType, now: Date): CustomerMessage {
  // Two days ahead (or yesterday), at a quarter-hour that looks like a real appointment.
  const at = (days: number) => {
    const date = new Date(now.getTime() + days * DAY);
    date.setUTCHours(13, 30, 0, 0);
    return date;
  };
  switch (type) {
    case "APPOINTMENT_CONFIRMATION":
      return { type, news: "booked", startsAt: at(2), service: null, practitioner: null };
    case "APPOINTMENT_REMINDER":
      return { type, startsAt: at(2), service: null, practitioner: null };
    case "NO_SHOW_RECOVERY":
      return { type, step: 1, startsAt: at(-1) };
    case "LEAD_RECOVERY":
      return { type, step: 1, service: null };
  }
}

export async function getAutomationsOverview(tx: Transaction, organizationId: string, now = new Date()) {
  const settings = await loadAutomationSettings(tx, organizationId);
  const establishment = await loadEstablishment(tx, organizationId);
  const since = new Date(now.getTime() - 30 * DAY);
  const totals = await tx
    .select({
      type: followups.automationType,
      sent: sql<number>`count(*) filter (where ${followups.status} = 'SENT')`.mapWith(Number),
      failed: sql<number>`count(*) filter (where ${followups.status} = 'FAILED')`.mapWith(Number),
    })
    .from(followups)
    .where(and(eq(followups.organizationId, organizationId), gte(followups.scheduledAt, since)))
    .groupBy(followups.automationType);
  const [reach] = await tx
    .select({ contacts: count(), withEmail: sql<number>`count(*) filter (where ${leads.email} is not null)`.mapWith(Number) })
    .from(leads)
    .where(eq(leads.organizationId, organizationId));
  const recent = await tx
    .select({
      id: followups.id,
      type: followups.automationType,
      status: followups.status,
      channel: followups.channel,
      at: sql<Date>`coalesce(${followups.processedAt}, ${followups.scheduledAt})`.mapWith(followups.scheduledAt),
      reason: sql<string | null>`coalesce(${followups.cancelledReason}, ${followups.lastError})`,
      leadId: leads.id,
      firstName: leads.firstName,
      lastName: leads.lastName,
      phone: leads.phone,
      email: leads.email,
      instagramHandle: leads.instagramHandle,
    })
    .from(followups)
    .innerJoin(leads, eq(leads.id, followups.leadId))
    .where(eq(followups.organizationId, organizationId))
    .orderBy(desc(sql`coalesce(${followups.processedAt}, ${followups.scheduledAt})`))
    .limit(12);

  const language = messageLanguage(establishment.defaultLanguage);
  return {
    canSend: reachable(establishment),
    replyTo: establishment.email,
    contacts: reach?.contacts ?? 0,
    contactsWithEmail: reach?.withEmail ?? 0,
    automations: AUTOMATION_TYPES.map((type) => ({
      ...settings[type],
      sent: totals.find((row) => row.type === type)?.sent ?? 0,
      failed: totals.find((row) => row.type === type)?.failed ?? 0,
      preview: composeMessage(sampleMessage(type, now), { language, firstName: "Marie", establishment }) as MessageContent,
    })),
    recent: recent.map(({ firstName, lastName, phone, email, instagramHandle, ...row }) => ({ ...row, name: leadDisplayName({ firstName, lastName, phone, email, instagramHandle }) })),
  };
}

export type AutomationsOverview = Awaited<ReturnType<typeof getAutomationsOverview>>;

export async function saveAutomation(ctx: TenantContext, input: { type: string; isEnabled: boolean; delays: number[] }, meta: RequestMeta, now = new Date()) {
  requirePermission(ctx.can("automations:manage"), "Seuls les propriétaires et administrateurs peuvent régler les automatisations.");
  const { type } = input;
  if (!isAutomationType(type)) throw new AppError("VALIDATION", "Automatisation inconnue.");
  const delays = AUTOMATION_DELAYS[type].filter((delay) => input.delays.includes(delay));
  if (input.isEnabled && AUTOMATION_DELAYS[type].length > 0 && delays.length === 0) throw new AppError("VALIDATION", "Gardez au moins un envoi, ou désactivez l'automatisation.");
  await withTenant(ctx.organization.id, async (tx) => {
    const before = (await loadAutomationSettings(tx, ctx.organization.id))[type];
    if (input.isEnabled && !before.isEnabled) {
      const establishment = await loadEstablishment(tx, ctx.organization.id);
      if (!ctx.organization.isDemo && !reachable(establishment)) {
        throw new AppError("CONFLICT", "Ajoutez d'abord l'email ou le téléphone de l'établissement : vos clientes doivent pouvoir vous répondre.");
      }
    }
    const values = {
      isEnabled: input.isEnabled,
      config: automationConfig(type, delays, input.isEnabled ? (before.enabledAt ?? now) : null),
      updatedByUserId: ctx.user.id,
      updatedAt: now,
    };
    await tx
      .insert(automations)
      .values({ organizationId: ctx.organization.id, type, ...values })
      .onConflictDoUpdate({ target: [automations.organizationId, automations.type], set: values });
    if (!input.isEnabled) {
      await tx
        .update(followups)
        .set({ status: "CANCELLED", cancelledReason: "Automatisation désactivée", processedAt: now, updatedAt: now })
        .where(and(eq(followups.organizationId, ctx.organization.id), eq(followups.automationType, type), eq(followups.status, "SCHEDULED")));
    }
    await recordAudit(tx, {
      organizationId: ctx.organization.id,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "automation.updated",
      entityType: "automation",
      metadata: { type, isEnabled: input.isEnabled, delays },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });
}

// ─── "Relancer" ─────────────────────────────────────────────────────────────

/** Why this contact cannot be followed up by email, in words, or null when they can. */
export function followUpObstacle(lead: Pick<typeof leads.$inferSelect, "email" | "marketingConsent" | "optedOutAt" | "isExistingClient">): string | null {
  if (!lead.email) return "Aucune adresse email sur la fiche.";
  if (mayContact("LEAD_RECOVERY", lead)) return null;
  return lead.marketingConsent === "UNKNOWN" ? "Cette personne n'a pas encore accepté de recevoir vos messages." : "Cette personne ne souhaite plus recevoir de messages.";
}

export async function followUpNow(ctx: TenantContext, leadId: string, now = new Date()) {
  requirePermission(ctx.can("conversations:reply"));
  return withTenant(ctx.organization.id, async (tx) => {
    const [lead] = await tx.select().from(leads).where(and(eq(leads.organizationId, ctx.organization.id), eq(leads.id, leadId)));
    if (!lead) throw new AppError("NOT_FOUND", "Ce contact n'existe plus.");
    const obstacle = followUpObstacle(lead);
    if (obstacle) throw new AppError("CONFLICT", obstacle);
    const [booked] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(and(eq(appointments.leadId, leadId), inArray(appointments.status, ["PENDING", "CONFIRMED"]), gt(appointments.startsAt, now)))
      .limit(1);
    if (booked) throw new AppError("CONFLICT", "Cette personne a déjà un rendez-vous à venir : inutile de la relancer.");
    const establishment = await loadEstablishment(tx, ctx.organization.id);
    if (!ctx.organization.isDemo && !reachable(establishment)) throw new AppError("CONFLICT", "Ajoutez d'abord l'email ou le téléphone de l'établissement dans la Knowledge Base.");
    // The latest conversation receives the note "Email envoyé".
    const conversation = await tx.query.conversations.findFirst({ where: (table, { eq: is }) => is(table.leadId, leadId), orderBy: (table, { desc: down }) => down(table.lastMessageAt), columns: { id: true } });
    const queued = await enqueue(
      tx,
      tenantOf(ctx),
      [{ automationType: "LEAD_RECOVERY", leadId, conversationId: conversation?.id ?? null, step: 1, dedupeKey: `manual:${leadId}:${now.toISOString().slice(0, 10)}` }],
      now,
    );
    if (queued === 0) throw new AppError("CONFLICT", "Cette personne a déjà été relancée aujourd'hui.");
    // Asked for by hand: it leaves now, whatever the hour.
    await tx.update(followups).set({ scheduledAt: now }).where(and(eq(followups.leadId, leadId), eq(followups.status, "SCHEDULED"), sql`${followups.dedupeKey} like 'manual:%'`));
  });
}

// ─── Campaigns ──────────────────────────────────────────────────────────────

export const campaignSchema = z.object({
  name: z.string().trim().min(2, "Donnez un nom à la campagne.").max(80, "80 caractères au plus."),
  segment: z.enum(CAMPAIGN_SEGMENTS, { error: "Choisissez qui contacter." }),
  days: z.coerce.number().refine((value): value is InactivityDays => (INACTIVITY_OPTIONS as readonly number[]).includes(value), "Période inconnue."),
  subject: z.string().trim().min(3, "Écrivez l'objet de l'email.").max(120, "120 caractères au plus.").refine((value) => !/[\r\n]/.test(value), "L'objet tient sur une ligne."),
  message: z.string().trim().min(20, "Écrivez votre message (20 caractères au moins).").max(3000, "3 000 caractères au plus."),
  includeClients: z.string().optional().transform((value) => value === "on"),
});
export type CampaignInput = z.infer<typeof campaignSchema>;

/** Nobody receives two campaigns within this time, whoever launches them. */
const CAMPAIGN_REST = 30 * DAY;

function audienceConditions(tx: Transaction, organizationId: string, segment: CampaignSegment, days: number, includeClients: boolean, now: Date): SQL {
  return and(
    eq(leads.organizationId, organizationId),
    ...inactiveClientConditions(days, now),
    segment === "never_returned" ? sql`${leads.visitCount} <= 1` : sql`${leads.visitCount} >= 2`,
    isNotNull(leads.email),
    isNull(leads.optedOutAt),
    includeClients ? or(eq(leads.marketingConsent, "GRANTED"), eq(leads.marketingConsent, "UNKNOWN")) : eq(leads.marketingConsent, "GRANTED"),
    notExists(
      tx
        .select({ one: sql`1` })
        .from(followups)
        .where(and(eq(followups.leadId, leads.id), eq(followups.automationType, "REACTIVATION"), ne(followups.status, "CANCELLED"), gte(followups.createdAt, new Date(now.getTime() - CAMPAIGN_REST)))),
    ),
  )!;
}

/** People a campaign would reach by email, per segment. */
export async function getCampaignAudience(tx: Transaction, organizationId: string, days: number, now = new Date()) {
  const size = async (segment: CampaignSegment) => {
    const [row] = await tx
      .select({ total: count(), consenting: sql<number>`count(*) filter (where ${leads.marketingConsent} = 'GRANTED')`.mapWith(Number) })
      .from(leads)
      .where(audienceConditions(tx, organizationId, segment, days, true, now));
    return { consenting: row?.consenting ?? 0, withClients: row?.total ?? 0 };
  };
  return { never_returned: await size("never_returned"), lost: await size("lost") };
}
export type CampaignAudience = Awaited<ReturnType<typeof getCampaignAudience>>;

export async function launchCampaign(ctx: TenantContext, input: CampaignInput, meta: RequestMeta, now = new Date()): Promise<{ id: string; recipients: number }> {
  requirePermission(ctx.can("campaigns:manage"), "Seuls les propriétaires et administrateurs peuvent lancer une campagne.");
  const organizationId = ctx.organization.id;
  return withTenant(organizationId, async (tx) => {
    // One launch at a time: a second click finds the people already written to.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`campaign:${organizationId}`}, 0))`);
    const establishment = await loadEstablishment(tx, organizationId);
    if (!ctx.organization.isDemo && !reachable(establishment)) throw new AppError("CONFLICT", "Ajoutez d'abord l'email ou le téléphone de l'établissement : vos clientes doivent pouvoir vous répondre.");
    const audience = await tx
      .select({ id: leads.id, status: leads.status })
      .from(leads)
      .where(audienceConditions(tx, organizationId, input.segment, input.days, input.includeClients, now))
      .orderBy(sql`${leads.lifetimeValueCents} desc nulls last`)
      .limit(CAMPAIGN_MAX_RECIPIENTS)
      .for("update");
    if (audience.length === 0) throw new AppError("CONFLICT", "Personne à contacter dans ce groupe : il faut une adresse email et un consentement.");

    const [campaign] = await tx
      .insert(campaigns)
      .values({
        organizationId,
        name: input.name,
        status: "RUNNING",
        channel: "EMAIL",
        inactivityDays: input.days,
        segment: { key: input.segment, includeClients: input.includeClients },
        subject: input.subject,
        messageTemplate: input.message,
        startedAt: now,
        createdByUserId: ctx.user.id,
        createdAt: now,
      })
      .returning({ id: campaigns.id });
    const id = campaign!.id;
    await tx.insert(campaignRecipients).values(audience.map((lead) => ({ organizationId, campaignId: id, leadId: lead.id, createdAt: now })));
    await enqueue(tx, tenantOf(ctx), audience.map((lead) => ({ automationType: "REACTIVATION" as const, leadId: lead.id, dedupeKey: `campaign:${id}:${lead.id}` })), now);
    await tx.update(followups).set({ campaignId: id }).where(and(eq(followups.organizationId, organizationId), sql`${followups.dedupeKey} like ${`campaign:${id}:%`}`));
    await tx.update(leads).set({ status: "REACTIVATION", updatedAt: now }).where(inArray(leads.id, audience.map((lead) => lead.id)));
    await tx.insert(leadStatusChanges).values(
      audience.map((lead) => ({ organizationId, leadId: lead.id, fromStatus: lead.status, toStatus: "REACTIVATION" as const, actorType: "USER" as const, actorUserId: ctx.user.id, reason: `Campagne « ${input.name} »` })),
    );
    await recordAudit(tx, {
      organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "campaign.launched",
      entityType: "campaign",
      entityId: id,
      metadata: { segment: input.segment, days: input.days, includeClients: input.includeClients, recipients: audience.length },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return { id, recipients: audience.length };
  });
}

/** Stops what has not left yet. People not written to go back to where they were. */
export async function stopCampaign(ctx: TenantContext, campaignId: string, meta: RequestMeta, now = new Date()): Promise<number> {
  requirePermission(ctx.can("campaigns:manage"));
  const organizationId = ctx.organization.id;
  return withTenant(organizationId, async (tx) => {
    const [campaign] = await tx
      .update(campaigns)
      .set({ status: "CANCELLED", completedAt: now, updatedAt: now })
      .where(and(eq(campaigns.organizationId, organizationId), eq(campaigns.id, campaignId), eq(campaigns.status, "RUNNING")))
      .returning({ id: campaigns.id });
    if (!campaign) throw new AppError("CONFLICT", "Cette campagne est déjà terminée.");
    const stopped = await tx
      .update(followups)
      .set({ status: "CANCELLED", cancelledReason: "Campagne arrêtée", processedAt: now, updatedAt: now })
      .where(and(eq(followups.campaignId, campaignId), eq(followups.status, "SCHEDULED")))
      .returning({ leadId: followups.leadId });
    if (stopped.length > 0) {
      const people = stopped.map((row) => row.leadId);
      await tx.update(campaignRecipients).set({ status: "SKIPPED" }).where(and(eq(campaignRecipients.campaignId, campaignId), inArray(campaignRecipients.leadId, people)));
      const history = await tx
        .selectDistinctOn([leadStatusChanges.leadId], { leadId: leadStatusChanges.leadId, fromStatus: leadStatusChanges.fromStatus, toStatus: leadStatusChanges.toStatus })
        .from(leadStatusChanges)
        .where(inArray(leadStatusChanges.leadId, people))
        .orderBy(leadStatusChanges.leadId, desc(leadStatusChanges.createdAt));
      for (const change of history) {
        if (change.toStatus !== "REACTIVATION" || !change.fromStatus) continue;
        await tx.update(leads).set({ status: change.fromStatus, updatedAt: now }).where(and(eq(leads.id, change.leadId), eq(leads.status, "REACTIVATION")));
        await tx.insert(leadStatusChanges).values({ organizationId, leadId: change.leadId, fromStatus: "REACTIVATION", toStatus: change.fromStatus, actorType: "USER", actorUserId: ctx.user.id, reason: "Campagne arrêtée" });
      }
    }
    await recordAudit(tx, {
      organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "campaign.stopped",
      entityType: "campaign",
      entityId: campaignId,
      metadata: { stopped: stopped.length },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return stopped.length;
  });
}

/** The campaign as clients will read it, sent to the person writing it. */
export async function sendCampaignTest(ctx: TenantContext, input: { subject: string; message: string }): Promise<string> {
  requirePermission(ctx.can("campaigns:manage"));
  if (ctx.organization.isDemo) throw new AppError("CONFLICT", "Dans la démonstration, aucun email n'est réellement envoyé.");
  const establishment = await withTenant(ctx.organization.id, (tx) => loadEstablishment(tx, ctx.organization.id));
  const firstName = ctx.user.name.split(" ")[0] ?? null;
  const language = messageLanguage(establishment.defaultLanguage);
  const content = composeMessage(
    { type: "REACTIVATION", subject: `[Test] ${fillCampaignText(input.subject, firstName)}`, body: fillCampaignText(input.message, firstName) },
    { language, firstName, establishment },
  );
  const result = await sendEmail(ctx.user.email, renderMessage(content, { type: "REACTIVATION", language, establishment, unsubscribeUrl: null }), {
    organizationId: ctx.organization.id,
    fromName: establishment.name,
    replyTo: establishment.email ?? undefined,
  });
  if (!result.ok) throw new AppError("CONFLICT", "L'email de test n'a pas pu partir. Réessayez dans un instant.");
  return ctx.user.email;
}
