"use client";

import { CalendarPlusIcon, Loader2Icon, SearchIcon, XIcon } from "lucide-react";
import { useActionState, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { createAppointmentAction, freeSlotsAction, searchLeadsAction } from "@/app/(app)/appointments/actions";
import { FormField } from "@/components/forms/form-field";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { fieldError, idleState } from "@/lib/forms/action-state";
import { formatDuration } from "@/lib/format";
import type { LeadOption } from "@/server/services/appointments";

import { SlotPicker, type SlotState } from "./slot-picker";

const ANYONE = "anyone";

export interface AgendaServiceOption {
  id: string;
  name: string;
  durationMinutes: number | null;
}

interface FormProps {
  services: AgendaServiceOption[];
  practitioners: Array<{ id: string; name: string }>;
  today: string;
  initialDay: string;
  initialLead: LeadOption | null;
  /** The establishment sends confirmation emails. */
  confirmationOn: boolean;
}

export function NewAppointmentDialog({ defaultOpen = false, ...props }: FormProps & { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <CalendarPlusIcon aria-hidden />
          Nouveau rendez-vous
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nouveau rendez-vous</DialogTitle>
          <DialogDescription>
            Seuls les créneaux libres sont proposés, selon vos horaires, la durée du soin et l&apos;équipe. {props.confirmationOn
              ? "La cliente reçoit une confirmation par email si sa fiche contient une adresse."
              : "La cliente n'est pas prévenue : activez la confirmation dans Automatisations."}
          </DialogDescription>
        </DialogHeader>
        <AppointmentForm {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function AppointmentForm({ services, practitioners, today, initialDay, initialLead, onDone }: FormProps & { onDone: () => void }) {
  const [state, formAction] = useActionState(createAppointmentAction, idleState);
  const [lead, setLead] = useState<LeadOption | null>(initialLead);
  const [serviceId, setServiceId] = useState("");
  const [practitionerId, setPractitionerId] = useState(ANYONE);
  const [day, setDay] = useState(initialDay < today ? today : initialDay);
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<SlotState>({ status: "idle" });
  const request = useRef(0);

  const load = async (next: { serviceId?: string; practitionerId?: string; day?: string }) => {
    const query = { serviceId, practitionerId, day, ...next };
    setTime("");
    if (!query.serviceId || !query.day) return setSlots({ status: "idle" });
    const current = ++request.current;
    setSlots({ status: "loading" });
    const result = await freeSlotsAction({ ...query, practitionerId: query.practitionerId === ANYONE ? "" : query.practitionerId });
    // A newer choice was made meanwhile.
    if (current !== request.current) return;
    setSlots(result.status === "ok" ? { status: "ready", slots: result.slots } : { status: "error", message: result.message });
  };

  // Once per answer: the parent re-rendering must not announce it again.
  const succeeded = useEffectEvent((message: string | undefined) => {
    toast.success(message ?? "Rendez-vous enregistré.");
    onDone();
  });
  useEffect(() => {
    if (state.status === "success") succeeded(state.message);
  }, [state]);

  return (
    <form action={formAction} className="grid gap-5">
      <FormMessage state={state.status === "error" ? state : idleState} />
      <input type="hidden" name="leadId" value={lead?.id ?? ""} />
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="practitionerId" value={practitionerId === ANYONE ? "" : practitionerId} />
      <input type="hidden" name="time" value={time} />

      <LeadPicker lead={lead} onChange={setLead} error={fieldError(state, "leadId")} />

      <div className="grid gap-5 sm:grid-cols-2">
        <FormField id="appointment-service" label="Prestation" error={fieldError(state, "serviceId")}>
          {(props) => (
            <Select
              value={serviceId}
              onValueChange={(value) => {
                setServiceId(value);
                void load({ serviceId: value });
              }}
            >
              <SelectTrigger {...props} className="h-10 w-full bg-card">
                <SelectValue placeholder="Choisir un soin" />
              </SelectTrigger>
              <SelectContent>
                {services.map((service) => (
                  <SelectItem key={service.id} value={service.id}>
                    {service.name}
                    {service.durationMinutes ? ` · ${formatDuration(service.durationMinutes)}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        {practitioners.length ? (
          <FormField id="appointment-practitioner" label="Avec" error={fieldError(state, "practitionerId")}>
            {(props) => (
              <Select
                value={practitionerId}
                onValueChange={(value) => {
                  setPractitionerId(value);
                  void load({ practitionerId: value });
                }}
              >
                <SelectTrigger {...props} className="h-10 w-full bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANYONE}>Première personne libre</SelectItem>
                  {practitioners.map((practitioner) => (
                    <SelectItem key={practitioner.id} value={practitioner.id}>
                      {practitioner.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
        ) : null}
        <FormField id="appointment-day" label="Date" error={fieldError(state, "day")}>
          {(props) => (
            <Input
              {...props}
              name="day"
              type="date"
              min={today}
              value={day}
              onChange={(event) => {
                setDay(event.target.value);
                void load({ day: event.target.value });
              }}
              required
            />
          )}
        </FormField>
      </div>

      <div className="grid gap-2">
        <p className="text-sm font-medium">Créneau</p>
        <SlotPicker state={slots} value={time} onChange={setTime} idle="Choisissez d'abord une prestation." />
        {fieldError(state, "time") ? <p className="text-[0.8125rem] font-medium text-destructive">{fieldError(state, "time")}</p> : null}
      </div>

      <FormField id="appointment-notes" label="Note pour l'équipe" error={fieldError(state, "notes")}>
        {(props) => <Textarea {...props} name="notes" rows={2} maxLength={500} placeholder="Facultatif" />}
      </FormField>

      <SubmitButton pendingLabel="Enregistrement…" disabled={!lead || !serviceId || !time} className="justify-self-end">
        Enregistrer le rendez-vous
      </SubmitButton>
    </form>
  );
}

function LeadPicker({ lead, onChange, error }: { lead: LeadOption | null; onChange: (lead: LeadOption | null) => void; error?: string }) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LeadOption[] | null>(null);
  const [searching, setSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  const search = (value: string) => {
    setQuery(value);
    clearTimeout(timer.current);
    const current = ++request.current;
    if (value.trim().length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const found = await searchLeadsAction(value).catch(() => []);
      if (current !== request.current) return;
      setResults(found);
      setSearching(false);
    }, 250);
  };

  if (lead) {
    return (
      <div className="grid gap-2">
        <p className="text-sm font-medium">Cliente</p>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{lead.name}</p>
            {lead.detail ? <p className="truncate text-xs text-muted-foreground">{lead.detail}</p> : null}
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Changer de cliente" onClick={() => onChange(null)}>
            <XIcon aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <FormField id="appointment-lead" label="Cliente" error={error} hint="Nom, téléphone ou email. Une nouvelle personne ? Créez d'abord sa fiche dans Leads.">
      {(props) => (
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input {...props} value={query} onChange={(event) => search(event.target.value)} autoComplete="off" placeholder="Rechercher une cliente" className="pl-9" aria-controls={listId} />
          {searching ? <Loader2Icon className="absolute top-1/2 right-3 -mt-2 size-4 animate-spin text-muted-foreground" aria-hidden /> : null}
          {results ? (
            <ul id={listId} className="absolute top-full right-0 left-0 z-20 mt-1 max-h-60 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-md">
              {results.length === 0 ? <li className="px-3 py-2 text-sm text-muted-foreground">Aucun contact trouvé.</li> : null}
              {results.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(option);
                      setResults(null);
                      setQuery("");
                    }}
                    className="w-full rounded-md px-3 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
                  >
                    <span className="font-medium">{option.name}</span>
                    {option.detail ? <span className="block text-xs text-muted-foreground">{option.detail}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </FormField>
  );
}
