"use server";

import type { ActionState } from "@/lib/forms/action-state";
import { actionFailure } from "@/server/actions";
import { unsubscribe } from "@/server/automations/unsubscribe";

export async function unsubscribeAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const target = await unsubscribe(formData.get("token"), "email_link");
    return target ? { status: "success" } : { status: "error", message: "" };
  } catch (error) {
    return actionFailure(error);
  }
}
