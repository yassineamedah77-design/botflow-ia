"use client";

import { cn } from "cn";
import Link from "next/link";
import { useId, useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ActionState } from "@/lib/forms/action-state";
import { useReady } from "@/lib/use-ready";

/*
 * Who writes the appointments asked for in conversation (settings and
 * onboarding step 10). One choice, saved as soon as it is made.
 */

const CHOICES = [
  {
    direct: true,
    title: "SOFIA réserve elle-même",
    detail: "Elle regarde les créneaux libres, en propose, puis inscrit le rendez-vous dans l'agenda. Vous êtes prévenu à chaque fois.",
  },
  {
    direct: false,
    title: "Votre équipe confirme",
    detail: "SOFIA note le soin, les jours souhaités et le nom de la cliente. Vous choisissez l'horaire et vous la recontactez.",
  },
] as const;

export function BookingMode({ direct, canChange, action }: { direct: boolean; canChange: boolean; action: (direct: boolean) => Promise<ActionState> }) {
  const name = useId();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [current, setCurrent] = useOptimistic(direct);

  function choose(next: boolean) {
    startTransition(async () => {
      setCurrent(next);
      const result = await action(next);
      if (result.status === "success") toast.success(result.message);
      if (result.status === "error") toast.error(result.message);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Qui prend les rendez-vous ?</CardTitle>
        <CardDescription className="mt-1 max-w-xl">Quand une cliente demande un rendez-vous à SOFIA dans une conversation.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <fieldset disabled={!ready || !canChange || pending} className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Qui prend les rendez-vous ?</legend>
          {CHOICES.map((choice) => {
            const selected = current === choice.direct;
            return (
              <label
                key={choice.title}
                className={cn(
                  "flex items-start gap-3 rounded-xl border border-border p-4 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  canChange && "cursor-pointer hover:bg-muted/40",
                  selected && "border-foreground bg-muted/40",
                )}
              >
                <input
                  type="radio"
                  name={name}
                  checked={selected}
                  onChange={() => choose(choice.direct)}
                  className="mt-0.5 size-4 shrink-0 accent-foreground outline-none"
                />
                <span>
                  <span className="block text-sm font-medium">{choice.title}</span>
                  <span className="mt-1 block text-[0.8125rem] leading-relaxed text-muted-foreground">{choice.detail}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <p className="max-w-2xl text-[0.8125rem] leading-relaxed text-muted-foreground">
          SOFIA regarde l&apos;agenda de la page Rendez-vous et ceux que vous avez reliés. Vous en utilisez un autre (Google, Outlook, Planity…) ?{" "}
          <Link href="/settings/calendars" className="font-medium text-foreground underline underline-offset-4">
            Reliez-le
          </Link>
          , ou choisissez « Votre équipe confirme » : sinon, deux clientes pourraient avoir la même heure.
          {canChange ? null : " Seuls les propriétaires et administrateurs peuvent changer ce réglage."}
        </p>
      </CardContent>
    </Card>
  );
}
