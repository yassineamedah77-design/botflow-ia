"use client";

import { cn } from "cn";
import { CalendarDaysIcon, Loader2Icon, PlusIcon, RefreshCwIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { useActionState, useEffect, useEffectEvent, useState, useTransition } from "react";
import { toast } from "sonner";

import { linkCalendarAction, recheckCalendarsAction, unlinkCalendarAction } from "@/app/(app)/settings/calendars/actions";
import { setSofiaBookingAction } from "@/app/(app)/settings/sofia/actions";
import { FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CALENDAR_GUIDES, CALENDAR_SOFTWARE, isCalendarSoftware, type CalendarSoftware } from "@/lib/calendars";
import { fieldError, idleState, submittedValue, type ActionState } from "@/lib/forms/action-state";
import { keepTogether } from "@/lib/format";
import { useReady } from "@/lib/use-ready";

export interface LinkedCalendarRow {
  id: string;
  label: string;
  software: CalendarSoftware;
  practitionerName: string | null;
  host: string;
  /** "il y a 2 minutes". */
  readLabel: string | null;
  problem: string | null;
}

interface Props {
  links: LinkedCalendarRow[];
  team: Array<{ id: string; name: string }>;
  booksDirectly: boolean;
  canEdit: boolean;
  demo: boolean;
}

function useAnnounced() {
  const [pending, startTransition] = useTransition();
  const run = (task: () => Promise<ActionState>, onSuccess?: () => void) =>
    startTransition(async () => {
      const result = await task();
      if (result.status === "error") toast.error(result.message);
      if (result.status === "success") {
        toast.success(result.message ?? "Enregistré.");
        onSuccess?.();
      }
    });
  return { pending, run };
}

export function LinkedCalendars({ links, team, booksDirectly, canEdit, demo }: Props) {
  const [adding, setAdding] = useState(false);
  const { pending, run } = useAnnounced();
  const editable = canEdit && !demo;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Les agendas que SOFIA regarde</CardTitle>
        <CardDescription className="mt-1 max-w-xl">
          Vous notez aussi des rendez-vous ailleurs ? Reliez cet agenda : SOFIA voit les heures déjà prises et ne propose que les autres.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        {links.length > 0 ? (
          <div className="grid gap-3">
            <ul className="grid gap-3" aria-label="Agendas reliés">
              {links.map((link) => (
                <li key={link.id} className="flex items-start gap-3 rounded-xl border border-border p-4">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <CalendarDaysIcon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                      <span className="break-words">{link.label}</span>
                      {link.problem ? <Badge variant="destructive">Illisible</Badge> : <Badge variant="success">Relié</Badge>}
                    </p>
                    <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted-foreground">
                      {link.practitionerName ? "" : "Agenda de toute l'équipe. "}
                      {link.readLabel ? `Lu ${link.readLabel}.` : ""}
                    </p>
                    {link.problem ? (
                      <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-destructive">
                        {link.problem} En attendant, SOFIA vous transmet les demandes au lieu de réserver.
                      </p>
                    ) : null}
                  </div>
                  {editable ? <RemoveLink link={link} disabled={pending} onConfirm={() => run(() => unlinkCalendarAction(link.id))} /> : null}
                </li>
              ))}
            </ul>
            {editable ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => run(recheckCalendarsAction)} disabled={pending}>
                  {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : <RefreshCwIcon aria-hidden />}
                  Relire maintenant
                </Button>
                {adding ? null : (
                  <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
                    <PlusIcon aria-hidden />
                    Relier un autre agenda
                  </Button>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {demo ? (
          <Alert variant="info">
            <CalendarDaysIcon aria-hidden />
            <AlertDescription>Dans cette démo, aucun vrai agenda n&apos;est relié. Choisissez le vôtre pour voir comment ça se passera.</AlertDescription>
          </Alert>
        ) : null}

        {links.length === 0 || adding ? (
          <LinkForm team={team} booksDirectly={booksDirectly} editable={editable} onLinked={() => setAdding(false)} onCancel={links.length > 0 ? () => setAdding(false) : null} />
        ) : null}

        <p className="max-w-2xl text-[0.8125rem] leading-relaxed text-muted-foreground">
          SOFIA relit vos agendas avant de proposer une heure, puis juste avant de réserver. Elle ne garde que les heures prises : ni les noms, ni les
          titres.
          {canEdit ? null : " Seuls les propriétaires et administrateurs peuvent relier un agenda."}
        </p>
      </CardContent>
    </Card>
  );
}

function RemoveLink({ link, disabled, onConfirm }: { link: LinkedCalendarRow; disabled: boolean; onConfirm: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Retirer ${link.label}`} disabled={disabled}>
          <Trash2Icon aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Retirer {link.label} ?</AlertDialogTitle>
          <AlertDialogDescription>SOFIA ne verra plus les rendez-vous de cet agenda et pourra proposer une heure déjà prise. Votre agenda lui-même ne change pas.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Garder</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            Retirer
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const EVERYONE = "everyone";

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
      <span className="flex size-8 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background tabular-nums" aria-hidden>
        {number}
      </span>
      <div className="grid min-w-0 gap-3">
        <h3 className="flex min-h-8 items-center text-[0.9375rem] font-semibold tracking-tight">
          <span className="sr-only">Étape {number} : </span>
          {title}
        </h3>
        {children}
      </div>
    </li>
  );
}

function LinkForm({ team, booksDirectly, editable, onLinked, onCancel }: { team: Props["team"]; booksDirectly: boolean; editable: boolean; onLinked: () => void; onCancel: (() => void) | null }) {
  const [state, formAction] = useActionState(linkCalendarAction, idleState);
  const [software, setSoftware] = useState<CalendarSoftware | null>(null);
  const [owner, setOwner] = useState(EVERYONE);
  const guide = software ? CALENDAR_GUIDES[software] : null;
  const ready = useReady();

  const linked = useEffectEvent((message: string | undefined) => {
    toast.success(message ?? "Agenda relié.");
    onLinked();
  });
  useEffect(() => {
    if (state.status === "success") linked(state.message);
    if (state.status === "error" && !state.fieldErrors) toast.error(state.message);
  }, [state]);

  return (
    <ol className="grid gap-7">
      <Step number={1} title="Quel agenda utilisez-vous ?">
        <fieldset disabled={!ready} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <legend className="sr-only">Quel agenda utilisez-vous ?</legend>
          {CALENDAR_SOFTWARE.map((value) => (
            <label
              key={value}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-sm font-medium transition-colors hover:bg-muted/40 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                software === value && "border-foreground bg-muted/40",
              )}
            >
              <input
                type="radio"
                name="calendar-software"
                value={value}
                checked={software === value}
                onChange={(event) => {
                  if (isCalendarSoftware(event.target.value)) setSoftware(event.target.value);
                }}
                className="size-4 shrink-0 accent-foreground outline-none"
              />
              {CALENDAR_GUIDES[value].name}
            </label>
          ))}
        </fieldset>
      </Step>

      {guide && software ? (
        <>
          <Step number={2} title={guide.link === "yes" ? "Copiez le lien de votre agenda" : "Demandez le lien de votre agenda"}>
            <ol className="grid gap-2.5 rounded-xl bg-muted p-4 text-sm leading-relaxed" data-testid="calendar-guide">
              {guide.steps.map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-card text-xs font-semibold tabular-nums" aria-hidden>
                    {index + 1}
                  </span>
                  {keepTogether(step)}
                </li>
              ))}
            </ol>
            {guide.note ? (
              <p className="flex gap-2.5 text-[0.8125rem] leading-relaxed text-muted-foreground">
                <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                {keepTogether(guide.note)}
              </p>
            ) : null}
            {booksDirectly && (guide.link === "ask" || software === "fresha") ? <LetTeamConfirm question={guide.link === "ask" ? "Pas de lien ?" : "Un agenda qui se remplit vite ?"} editable={editable} /> : null}
          </Step>

          <Step number={3} title="Collez-le ici">
            {/* The choice above stays out of the form: React resets a form after each answer. */}
            <form action={formAction} className="grid gap-4">
              <input type="hidden" name="software" value={software} />
              <FormField id="calendar-address" label="Lien de votre agenda" error={fieldError(state, "address")} hint="Gardez ce lien pour vous : il permet de lire votre agenda. SOFIA le range sous clé.">
                {(props) => (
                  <Input
                    {...props}
                    name="address"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="https://…"
                    defaultValue={submittedValue(state, "address")}
                    disabled={!editable}
                  />
                )}
              </FormField>
              {team.length > 0 ? (
                <FormField id="calendar-owner" label="À qui est cet agenda ?" error={fieldError(state, "practitionerId")} hint="Un agenda par personne est plus précis : SOFIA sait alors qui est occupé.">
                  {(props) => (
                    <Select value={owner} onValueChange={setOwner} disabled={!editable}>
                      <SelectTrigger {...props} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EVERYONE}>Toute l&apos;équipe (agenda partagé)</SelectItem>
                        {team.map((person) => (
                          <SelectItem key={person.id} value={person.id}>
                            {person.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
              ) : null}
              <input type="hidden" name="practitionerId" value={owner === EVERYONE ? "" : owner} />
              <div className="flex flex-col gap-2 sm:flex-row">
                <SubmitButton pendingLabel="Lecture de l'agenda…" disabled={!editable}>
                  Relier cet agenda
                </SubmitButton>
                {onCancel ? (
                  <Button type="button" variant="ghost" onClick={onCancel}>
                    Annuler
                  </Button>
                ) : null}
              </div>
            </form>
          </Step>
          {guide.back ? (
            <Step number={4} title="Et dans l'autre sens ?">
              <p className="text-sm leading-relaxed text-muted-foreground">{keepTogether(guide.back)}</p>
            </Step>
          ) : null}
        </>
      ) : null}
    </ol>
  );
}

/** For agendas SOFIA cannot follow closely: the team keeps the last word, in one click. */
function LetTeamConfirm({ question, editable }: { question: string; editable: boolean }) {
  const { pending, run } = useAnnounced();
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm leading-relaxed text-muted-foreground">
        <span className="block font-medium text-foreground">{question}</span>
        SOFIA recueille la demande, votre équipe choisit l&apos;heure.
      </p>
      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => run(() => setSofiaBookingAction(false))} disabled={!editable || pending}>
        Laisser mon équipe confirmer
      </Button>
    </div>
  );
}
