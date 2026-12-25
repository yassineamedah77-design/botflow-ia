import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { withSystem, withTenant } from "@/server/db/context";
import { campaignRecipients, consentRecords, followups, leads, organizations } from "@/server/db/schema";
import { recordEvent } from "@/server/observability/audit";
import { sha256Hex } from "@/server/security/crypto";

import { messageLanguage, type MessageLanguage } from "./messages";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;

export interface UnsubscribeTarget {
  organizationId: string;
  leadId: string;
  followupId: string;
  campaignId: string | null;
  establishment: string;
  language: MessageLanguage;
  alreadyDone: boolean;
}

/** Who a link belongs to. The token alone names the person: no address is asked for, none is shown. */
export async function findUnsubscribeTarget(token: unknown): Promise<UnsubscribeTarget | null> {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const [row] = await withSystem((tx) =>
    tx
      .select({
        organizationId: followups.organizationId,
        leadId: followups.leadId,
        followupId: followups.id,
        campaignId: followups.campaignId,
        establishment: organizations.name,
        defaultLanguage: organizations.defaultLanguage,
        language: leads.language,
        optedOutAt: leads.optedOutAt,
      })
      .from(followups)
      .innerJoin(leads, eq(leads.id, followups.leadId))
      .innerJoin(organizations, eq(organizations.id, followups.organizationId))
      .where(eq(followups.unsubscribeHash, sha256Hex(token)))
      .limit(1),
  );
  if (!row) return null;
  const { defaultLanguage, language, optedOutAt, ...target } = row;
  return { ...target, language: messageLanguage(language, defaultLanguage), alreadyDone: optedOutAt !== null };
}

/** Immediate and final: no offer or follow-up leaves after this, on any channel. */
export async function unsubscribe(token: unknown, source: "email_link" | "email_one_click", now = new Date()): Promise<UnsubscribeTarget | null> {
  const target = await findUnsubscribeTarget(token);
  if (!target) return null;
  await withTenant(target.organizationId, async (tx) => {
    const [lead] = await tx.select({ optedOutAt: leads.optedOutAt }).from(leads).where(eq(leads.id, target.leadId)).for("update");
    if (!lead || lead.optedOutAt) return;
    await tx
      .update(leads)
      .set({ optedOutAt: now, marketingConsent: "WITHDRAWN", marketingConsentUpdatedAt: now, updatedAt: now })
      .where(eq(leads.id, target.leadId));
    await tx.insert(consentRecords).values({
      organizationId: target.organizationId,
      leadId: target.leadId,
      purpose: "MARKETING",
      status: "WITHDRAWN",
      source,
      proof: { followupId: target.followupId, at: now.toISOString() },
    });
    await tx
      .update(followups)
      .set({ status: "CANCELLED", cancelledReason: "Désinscription", processedAt: now, updatedAt: now })
      .where(
        and(
          eq(followups.leadId, target.leadId),
          eq(followups.status, "SCHEDULED"),
          inArray(followups.automationType, ["LEAD_RECOVERY", "REACTIVATION", "NO_SHOW_RECOVERY"]),
        ),
      );
    if (target.campaignId) {
      await tx
        .update(campaignRecipients)
        .set({ status: "OPTED_OUT", repliedAt: now })
        .where(and(eq(campaignRecipients.campaignId, target.campaignId), eq(campaignRecipients.leadId, target.leadId), inArray(campaignRecipients.status, ["PENDING", "SENT"])));
    }
    await recordEvent(tx, { organizationId: target.organizationId, type: "LEAD_UPDATED", message: "Contact unsubscribed from an email", entityType: "lead", entityId: target.leadId });
  });
  return target;
}
