"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionState } from "@/lib/forms/action-state";
import { actionFailure, formObject, validationFailure } from "@/server/actions";
import { runAutomationsSoon } from "@/server/automations/triggers";
import { getActionTenant } from "@/server/auth/dal";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { getRequestMeta } from "@/server/security/request";
import { campaignSchema, followUpNow, launchCampaign, saveAutomation, sendCampaignTest, stopCampaign } from "@/server/services/automations";

const settingsSchema = z.object({ type: z.string(), isEnabled: z.boolean(), delays: z.array(z.number().int()).max(10) });

export async function saveAutomationAction(input: { type: string; isEnabled: boolean; delays: number[] }): Promise<ActionState> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "Réglage invalide." };
  try {
    const ctx = await getActionTenant();
    await saveAutomation(ctx, parsed.data, await getRequestMeta());
    runAutomationsSoon(ctx.organization.id);
    revalidatePath("/automations");
    return { status: "success", message: "Réglage enregistré." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function followUpNowAction(leadId: string): Promise<ActionState> {
  if (!z.uuid().safeParse(leadId).success) return { status: "error", message: "Contact introuvable." };
  try {
    const ctx = await getActionTenant();
    await followUpNow(ctx, leadId);
    runAutomationsSoon(ctx.organization.id);
    revalidatePath("/inbox");
    revalidatePath("/automations");
    return { status: "success", message: ctx.organization.isDemo ? "Relance simulée : dans la démo, aucun email ne part." : "Relance envoyée par email." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function launchCampaignAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = campaignSchema.safeParse(formObject(formData));
  if (!parsed.success) return validationFailure(parsed.error, formData);
  try {
    const ctx = await getActionTenant();
    const { recipients } = await launchCampaign(ctx, parsed.data, await getRequestMeta());
    runAutomationsSoon(ctx.organization.id);
    revalidatePath("/reactivation");
    revalidatePath("/leads", "layout");
    return { status: "success", message: `Campagne lancée : ${recipients} destinataire${recipients > 1 ? "s" : ""}.` };
  } catch (error) {
    return actionFailure(error, formData);
  }
}

export async function stopCampaignAction(campaignId: string): Promise<ActionState> {
  if (!z.uuid().safeParse(campaignId).success) return { status: "error", message: "Campagne introuvable." };
  try {
    const stopped = await stopCampaign(await getActionTenant(), campaignId, await getRequestMeta());
    revalidatePath("/reactivation");
    revalidatePath("/leads", "layout");
    return { status: "success", message: `Campagne arrêtée : ${stopped} envoi${stopped > 1 ? "s" : ""} annulé${stopped > 1 ? "s" : ""}.` };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function sendCampaignTestAction(input: { subject: string; message: string }): Promise<ActionState> {
  const parsed = campaignSchema.pick({ subject: true, message: true }).safeParse(input);
  if (!parsed.success) return { status: "error", message: "Écrivez d'abord l'objet et le message." };
  try {
    const ctx = await getActionTenant();
    const limit = await consumeRateLimit("campaignTestsByUser", ctx.user.id);
    if (!limit.allowed) return { status: "error", message: "Trop d'essais. Réessayez dans une heure." };
    return { status: "success", message: `Email de test envoyé à ${await sendCampaignTest(ctx, parsed.data)}.` };
  } catch (error) {
    return actionFailure(error);
  }
}
