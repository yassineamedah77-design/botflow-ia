"use server";

import { revalidatePath } from "next/cache";

import type { ActionState } from "@/lib/forms/action-state";
import { whatsappConnectionSchema } from "@/lib/validation/whatsapp";
import { widgetAppearanceSchema, widgetSiteSchema } from "@/lib/validation/widget";
import type { WidgetSettings } from "@/lib/widget";
import { actionFailure, validationFailure } from "@/server/actions";
import { getActionTenant } from "@/server/auth/dal";
import { getRequestMeta } from "@/server/security/request";
import { saveWidgetSettings } from "@/server/services/widget-settings";
import { connectWhatsapp, disconnectWhatsapp } from "@/server/whatsapp/connection";

function textOf(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : undefined;
}

async function save(changes: Partial<WidgetSettings>, formData: FormData, message: string): Promise<ActionState> {
  try {
    await saveWidgetSettings(await getActionTenant(), changes, await getRequestMeta());
  } catch (error) {
    return actionFailure(error, formData);
  }
  revalidatePath("/channels", "layout");
  revalidatePath("/onboarding", "layout");
  return { status: "success", message };
}

/** Step 1 of the installation: the website the bubble may show on. */
export async function saveWidgetSiteAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = widgetSiteSchema.safeParse({ allowedDomains: (textOf(formData, "allowedDomains") ?? "").split(/[\s,;]+/) });
  if (!parsed.success) return validationFailure(parsed.error, formData);
  return save(parsed.data, formData, "Adresse enregistrée.");
}

export async function saveWidgetSettingsAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = widgetAppearanceSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    accentColor: textOf(formData, "accentColor"),
    position: textOf(formData, "position"),
    greeting: textOf(formData, "greeting"),
    whatsappButton: formData.get("whatsappButton") === "on",
    privacyUrl: textOf(formData, "privacyUrl"),
  });
  if (!parsed.success) return validationFailure(parsed.error, formData);
  return save(parsed.data, formData, "Réglages enregistrés.");
}

export async function connectWhatsappAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = whatsappConnectionSchema.safeParse({
    phoneNumberId: formData.get("phoneNumberId"),
    businessAccountId: formData.get("businessAccountId"),
    accessToken: formData.get("accessToken"),
  });
  if (!parsed.success) return validationFailure(parsed.error, formData);
  let connected;
  try {
    connected = await connectWhatsapp(await getActionTenant(), parsed.data, await getRequestMeta());
  } catch (error) {
    return actionFailure(error, formData);
  }
  revalidatePath("/channels", "layout");
  revalidatePath("/onboarding", "layout");
  revalidatePath("/inbox");
  return { status: "success", message: `WhatsApp connecté : ${connected.displayName}.` };
}

export async function disconnectWhatsappAction(_previous: ActionState, _formData: FormData): Promise<ActionState> {
  try {
    await disconnectWhatsapp(await getActionTenant(), await getRequestMeta());
  } catch (error) {
    return actionFailure(error);
  }
  revalidatePath("/channels", "layout");
  revalidatePath("/inbox");
  return { status: "success", message: "WhatsApp déconnecté : SOFIA n'envoie plus rien sur ce numéro." };
}
