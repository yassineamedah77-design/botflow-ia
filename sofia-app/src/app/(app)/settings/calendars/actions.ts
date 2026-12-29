"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionState } from "@/lib/forms/action-state";
import { calendarLinkSchema } from "@/lib/validation/calendars";
import { actionFailure, formObject, validationFailure } from "@/server/actions";
import { getActionTenant } from "@/server/auth/dal";
import { getRequestMeta } from "@/server/security/request";
import { linkCalendar, recheckCalendars, setCalendarFeed, setCalendarInvites, unlinkCalendar } from "@/server/services/calendars";

function revalidateCalendars() {
  revalidatePath("/settings/calendars");
  revalidatePath("/appointments");
}

export async function linkCalendarAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = calendarLinkSchema.safeParse(formObject(formData));
  if (!parsed.success) return validationFailure(parsed.error, formData);
  try {
    const { label, upcoming } = await linkCalendar(await getActionTenant(), parsed.data, await getRequestMeta());
    revalidateCalendars();
    const found = upcoming === 0 ? "Il ne contient aucune heure prise pour l'instant." : `SOFIA y voit ${upcoming} ${upcoming > 1 ? "heures prises" : "heure prise"} à venir.`;
    return { status: "success", message: `${label} est relié. ${found}` };
  } catch (error) {
    return actionFailure(error, formData);
  }
}

export async function unlinkCalendarAction(linkId: string): Promise<ActionState> {
  if (!z.uuid().safeParse(linkId).success) return { status: "error", message: "Agenda introuvable." };
  try {
    await unlinkCalendar(await getActionTenant(), linkId, await getRequestMeta());
  } catch (error) {
    return actionFailure(error);
  }
  revalidateCalendars();
  return { status: "success", message: "Agenda retiré : SOFIA ne le regarde plus." };
}

export async function recheckCalendarsAction(): Promise<ActionState> {
  try {
    const { unreadable } = await recheckCalendars(await getActionTenant());
    revalidateCalendars();
    if (unreadable.length > 0) return { status: "error", message: `Toujours illisible : ${unreadable.map((link) => link.label).join(", ")}.` };
    return { status: "success", message: "Vos agendas viennent d'être relus." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function setCalendarFeedAction(on: boolean): Promise<ActionState> {
  if (typeof on !== "boolean") return { status: "error", message: "Action inconnue." };
  try {
    await setCalendarFeed(await getActionTenant(), on, await getRequestMeta());
  } catch (error) {
    return actionFailure(error);
  }
  revalidatePath("/settings/calendars");
  return { status: "success", message: on ? "Votre lien est prêt." : "Lien supprimé : il ne fonctionne plus nulle part." };
}

export async function setCalendarInvitesAction(userId: string | null): Promise<ActionState> {
  if (userId !== null && !z.uuid().safeParse(userId).success) return { status: "error", message: "Personne introuvable." };
  try {
    const email = await setCalendarInvites(await getActionTenant(), userId, await getRequestMeta());
    revalidatePath("/settings/calendars");
    return { status: "success", message: email ? `Les prochains rendez-vous arriveront dans l'agenda de ${email}.` : "Plus aucune invitation ne sera envoyée." };
  } catch (error) {
    return actionFailure(error);
  }
}
