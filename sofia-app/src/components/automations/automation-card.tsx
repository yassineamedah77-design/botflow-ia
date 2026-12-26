"use client";

import { BellRingIcon, CalendarCheck2Icon, CheckIcon, EyeIcon, MessageCircleReplyIcon, UserRoundXIcon } from "lucide-react";
import { cn } from "cn";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { saveAutomationAction } from "@/app/(app)/automations/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { AUTOMATION_DELAYS, formatDelay, type AutomationType } from "@/lib/automations";

const COPY: Record<AutomationType, { title: string; text: string; delays: string; start: string; icon: React.ComponentType<{ className?: string }> }> = {
  APPOINTMENT_CONFIRMATION: {
    title: "Confirmation de rendez-vous",
    text: "Dès qu'un rendez-vous est pris, déplacé ou annulé, la cliente reçoit le récapitulatif.",
    delays: "Envoi immédiat",
    start: "Rendez-vous pris",
    icon: CalendarCheck2Icon,
  },
  APPOINTMENT_REMINDER: {
    title: "Rappel avant le rendez-vous",
    text: "Un petit mot avant la visite, pour éviter les oublis et les absences.",
    delays: "Avant la visite",
    start: "Visite prévue",
    icon: BellRingIcon,
  },
  NO_SHOW_RECOVERY: {
    title: "Relance après une absence",
    text: "La cliente n'est pas venue ? Un message sans reproche lui propose un autre créneau.",
    delays: "Après l'absence",
    start: "Absence notée",
    icon: UserRoundXIcon,
  },
  LEAD_RECOVERY: {
    title: "Relance des demandes sans suite",
    text: "Une personne qui a cessé de répondre reçoit une relance douce, seulement si elle a accepté vos messages.",
    delays: "Après votre dernier message",
    start: "Silence",
    icon: MessageCircleReplyIcon,
  },
};

export interface EmailPreview {
  subject: string;
  heading: string;
  paragraphs: string[];
  details: Array<{ label: string; value: string }>;
}

export function EmailPreviewCard({ preview, sender }: { preview: EmailPreview; sender: string }) {
  const [first, second, ...others] = preview.paragraphs;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
      <div className="border-b border-border bg-card px-4 py-3 text-sm">
        <p className="truncate text-muted-foreground">
          De <span className="font-medium text-foreground">{sender}</span>
        </p>
        <p className="mt-0.5 font-medium">{preview.subject}</p>
      </div>
      <div className="p-4 sm:p-5">
        <div className="rounded-xl border border-border bg-card p-5 text-sm leading-relaxed">
          <p className="mb-3 font-heading text-lg leading-snug font-semibold">{preview.heading}</p>
          {first ? <p className="mb-3">{first}</p> : null}
          {second ? <p className="mb-3 whitespace-pre-line">{second}</p> : null}
          {preview.details.length > 0 ? (
            <dl className="mb-3 grid gap-2 rounded-lg bg-muted/60 p-3">
              {preview.details.map((detail) => (
                <div key={detail.label} className="grid grid-cols-[5rem_1fr] gap-2">
                  <dt className="text-muted-foreground">{detail.label}</dt>
                  <dd className="font-medium">{detail.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {others.map((paragraph, index) => (
            <p key={index} className="mb-3 whitespace-pre-line last:mb-0">
              {paragraph}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AutomationCard({
  type,
  isEnabled,
  delays,
  sent,
  failed,
  preview,
  sender,
  canManage,
  index,
}: {
  type: AutomationType;
  isEnabled: boolean;
  delays: number[];
  sent: number;
  failed: number;
  preview: EmailPreview;
  sender: string;
  canManage: boolean;
  index: number;
}) {
  const copy = COPY[type];
  const Icon = copy.icon;
  const options = AUTOMATION_DELAYS[type];
  const titleId = useId();
  const [saved, setSaved] = useState({ isEnabled, delays });
  const [pending, startTransition] = useTransition();

  function save(next: typeof saved) {
    const previous = saved;
    setSaved(next);
    startTransition(async () => {
      const result = await saveAutomationAction({ type, ...next });
      if (result.status === "error") {
        setSaved(previous);
        toast.error(result.message);
      } else if (next.isEnabled !== previous.isEnabled) {
        toast.success(next.isEnabled ? `${copy.title} : activé.` : `${copy.title} : désactivé.`);
      }
    });
  }

  function toggleDelay(delay: number) {
    const next = saved.delays.includes(delay) ? saved.delays.filter((value) => value !== delay) : [...saved.delays, delay];
    if (next.length === 0) return toast.error("Gardez au moins un envoi, ou désactivez l'automatisation.");
    save({ ...saved, delays: next });
  }

  const steps = options.filter((delay) => saved.delays.includes(delay));

  return (
    <Card
      className="animate-in fill-mode-both duration-500 fade-in slide-in-from-bottom-3 motion-reduce:animate-none"
      style={{ animationDelay: `${index * 70}ms` }}
      data-testid={`automation-${type}`}
    >
      <CardContent className="grid gap-5">
        <div className="flex items-start gap-3">
          <span className={cn("mt-0.5 shrink-0 transition-colors duration-500", saved.isEnabled ? "text-sofia" : "text-muted-foreground")}>
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-semibold">
              {copy.title}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.text}</p>
          </div>
          <Switch
            checked={saved.isEnabled}
            onCheckedChange={(checked) => save({ ...saved, isEnabled: checked })}
            disabled={!canManage || pending}
            aria-labelledby={titleId}
            className="mt-1"
          />
        </div>

        {/* What happens, from left to right. */}
        <div className="flex items-center gap-0 text-xs" aria-hidden>
          <span className="shrink-0 rounded-full border border-border bg-card px-2.5 py-1 font-medium">{copy.start}</span>
          {(steps.length ? steps : [0]).map((delay, step) => (
            <span key={delay} className="flex min-w-0 flex-1 items-center">
              <span className="relative h-px min-w-3 flex-1 overflow-hidden bg-border">
                {saved.isEnabled ? <span className="flow-pulse absolute inset-y-0 w-1/2 bg-linear-to-r from-transparent via-sofia to-transparent" style={{ animationDelay: `${step * 0.5}s` }} /> : null}
              </span>
              <span className={cn("shrink-0 rounded-full px-2.5 py-1 font-medium transition-colors duration-500", saved.isEnabled ? "bg-sofia-soft text-sofia-strong" : "bg-muted text-muted-foreground")}>
                {delay === 0 ? "Email" : `${type === "APPOINTMENT_REMINDER" ? "−" : "+"}${formatDelay(delay)}`}
              </span>
            </span>
          ))}
        </div>

        {options.length > 0 ? (
          <fieldset className="grid gap-2" disabled={!canManage || pending}>
            <legend className="mb-2 text-xs font-medium text-muted-foreground">{copy.delays}</legend>
            <div className="flex flex-wrap gap-2">
              {options.map((delay) => {
                const chosen = saved.delays.includes(delay);
                return (
                  <button
                    key={delay}
                    type="button"
                    role="checkbox"
                    aria-checked={chosen}
                    onClick={() => toggleDelay(delay)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
                      chosen ? "border-foreground/70 bg-card text-foreground" : "border-border text-muted-foreground hover:border-input hover:text-foreground",
                    )}
                  >
                    {chosen ? <CheckIcon className="size-3.5 text-sofia" aria-hidden /> : null}
                    {formatDelay(delay)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm">
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground tabular">{sent.toLocaleString("fr-FR")}</span> envoyé{sent > 1 ? "s" : ""} en 30 jours
            {failed > 0 ? <span className="text-destructive"> · {failed} en échec</span> : null}
          </p>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="ghost" size="sm">
                <EyeIcon aria-hidden />
                Voir l&apos;email
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>{copy.title}</DialogTitle>
                <DialogDescription>Exemple pour une cliente prénommée Marie. Chaque cliente le reçoit dans sa langue.</DialogDescription>
              </DialogHeader>
              <EmailPreviewCard preview={preview} sender={sender} />
            </DialogContent>
          </Dialog>
        </div>
      </CardContent>
    </Card>
  );
}
