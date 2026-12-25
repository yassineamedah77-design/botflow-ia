"use server";

import { revalidatePath } from "next/cache";

import type { ActionState } from "@/lib/forms/action-state";
import { formatDateTime } from "@/lib/format";
import { appointmentFormSchema, appointmentMoveSchema, appointmentOutcomeSchema, slotQuerySchema } from "@/lib/validation/appointments";
import { actionFailure, formObject, validationFailure } from "@/server/actions";
import { runAutomationsSoon } from "@/server/automations/triggers";
import { getActionTenant } from "@/server/auth/dal";
import { getRequestMeta } from "@/server/security/request";
import {
  createAppointment,
  getFreeSlots,
  moveAppointment,
  searchLeadOptions,
  setAppointmentOutcome,
  type LeadOption,
} from "@/server/services/appointments";

function revalidateAgenda() {
  revalidatePath("/appointments");
  revalidatePath("/leads", "layout");
  revalidatePath("/inbox");
  revalidatePath("/dashboard");
  revalidatePath("/analytics");
}

export async function searchLeadsAction(query: string): Promise<LeadOption[]> {
  if (typeof query !== "string") return [];
  return searchLeadOptions(await getActionTenant(), query);
}

export type SlotsResult = { status: "ok"; slots: string[] } | { status: "error"; message: string };

export async function freeSlotsAction(input: { serviceId: string; practitionerId: string; day: string; excludeId?: string }): Promise<SlotsResult> {
  const parsed = slotQuerySchema.safeParse({ ...input, excludeId: input.excludeId ?? "" });
  if (!parsed.success) return { status: "error", message: "Choisissez une prestation et une date." };
  try {
    return { status: "ok", slots: await getFreeSlots(await getActionTenant(), parsed.data) };
  } catch (error) {
    const failure = actionFailure(error);
    return { status: "error", message: failure.status === "error" ? failure.message : "Créneaux indisponibles." };
  }
}

export async function createAppointmentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = appointmentFormSchema.safeParse(formObject(formData));
  if (!parsed.success) return validationFailure(parsed.error, formData);
  try {
    const ctx = await getActionTenant();
    const { startsAt } = await createAppointment(ctx, parsed.data, await getRequestMeta());
    runAutomationsSoon(ctx.organization.id);
    revalidateAgenda();
    return { status: "success", message: `Rendez-vous enregistré : ${formatDateTime(startsAt, { timeZone: ctx.organization.timezone })}.` };
  } catch (error) {
    return actionFailure(error, formData);
  }
}

export async function moveAppointmentAction(input: { appointmentId: string; day: string; time: string }): Promise<ActionState> {
  const parsed = appointmentMoveSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "Choisissez une date et un créneau." };
  try {
    const ctx = await getActionTenant();
    const { startsAt } = await moveAppointment(ctx, parsed.data, await getRequestMeta());
    runAutomationsSoon(ctx.organization.id);
    revalidateAgenda();
    return { status: "success", message: `Nouveau créneau : ${formatDateTime(startsAt, { timeZone: ctx.organization.timezone })}.` };
  } catch (error) {
    return actionFailure(error);
  }
}

const OUTCOME_MESSAGES = {
  CONFIRMED: "Rendez-vous confirmé.",
  COMPLETED: "Rendez-vous honoré : le montant est compté.",
  NO_SHOW: "Absence enregistrée.",
  CANCELLED: "Rendez-vous annulé.",
} as const;

export async function setAppointmentOutcomeAction(input: { appointmentId: string; outcome: string }): Promise<ActionState> {
  const parsed = appointmentOutcomeSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "Rendez-vous introuvable." };
  try {
    const ctx = await getActionTenant();
    await setAppointmentOutcome(ctx, parsed.data, await getRequestMeta());
    runAutomationsSoon(ctx.organization.id);
    revalidateAgenda();
    return { status: "success", message: OUTCOME_MESSAGES[parsed.data.outcome] };
  } catch (error) {
    return actionFailure(error);
  }
}
