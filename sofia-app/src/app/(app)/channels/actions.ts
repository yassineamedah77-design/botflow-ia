"use server";

import { revalidatePath } from "next/cache";

import type { ActionState } from "@/lib/forms/action-state";
import { widgetAppearanceSchema, widgetSiteSchema } from "@/lib/validation/widget";
import type { WidgetSettings } from "@/lib/widget";
import { actionFailure, validationFailure } from "@/server/actions";
import { getActionTenant } from "@/server/auth/dal";
import { getRequestMeta } from "@/server/security/request";
import { saveWidgetSettings } from "@/server/services/widget-settings";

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
