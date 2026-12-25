"use client";

import { CheckCircle2Icon } from "lucide-react";
import { useActionState } from "react";

import { SubmitButton } from "@/components/forms/submit-button";
import { idleState } from "@/lib/forms/action-state";

import { unsubscribeAction } from "./actions";

export interface UnsubscribeCopy {
  title: string;
  text: string;
  button: string;
  done: string;
  doneText: string;
  failed: string;
}

export function UnsubscribeForm({ token, copy, alreadyDone }: { token: string; copy: UnsubscribeCopy; alreadyDone: boolean }) {
  const [state, action] = useActionState(unsubscribeAction, idleState);
  if (alreadyDone || state.status === "success") {
    return (
      <div role="status" className="animate-in duration-500 fade-in slide-in-from-bottom-2">
        <CheckCircle2Icon className="size-8 text-success" aria-hidden />
        <h1 className="mt-5 text-2xl font-semibold">{copy.done}</h1>
        <p className="mt-3 leading-relaxed text-muted-foreground">{copy.doneText}</p>
      </div>
    );
  }
  return (
    <form action={action}>
      <h1 className="text-2xl font-semibold">{copy.title}</h1>
      <p className="mt-3 leading-relaxed text-muted-foreground">{copy.text}</p>
      <input type="hidden" name="token" value={token} />
      <SubmitButton className="mt-6 w-full" size="lg">
        {copy.button}
      </SubmitButton>
      {state.status === "error" ? (
        <p role="alert" className="mt-3 text-sm font-medium text-destructive">
          {copy.failed}
        </p>
      ) : null}
    </form>
  );
}
