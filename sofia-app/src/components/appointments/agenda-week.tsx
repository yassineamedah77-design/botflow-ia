"use client";

import { cn } from "cn";
import { CalendarClockIcon, CheckIcon, MessageSquareTextIcon, PhoneIcon, SparklesIcon, UserXIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { freeSlotsAction, moveAppointmentAction, setAppointmentOutcomeAction } from "@/app/(app)/appointments/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { APPOINTMENT_STATUS_META, ATTRIBUTION_LABELS, type AppointmentStatus, type AttributionType } from "@/lib/crm";
import type { ActionState } from "@/lib/forms/action-state";
import type { AppointmentOutcome } from "@/lib/validation/appointments";

import { SlotPicker, type SlotState } from "./slot-picker";

/** An appointment with every label already formatted in the establishment's time zone. */
export interface AgendaItem {
  id: string;
  leadId: string;
  leadName: string;
  phone: string | null;
  phoneHref: string | null;
  serviceId: string | null;
  serviceName: string;
  practitionerName: string | null;
  status: AppointmentStatus;
  attribution: AttributionType | null;
  conversationId: string | null;
  notes: string | null;
  price: string | null;
  timeLabel: string;
  fullLabel: string;
  started: boolean;
  startMinute: number;
  endMinute: number;
  column: number;
  columns: number;
}

export interface AgendaDay {
  iso: string;
  weekday: string;
  dayNumber: string;
  isToday: boolean;
  /** Opening ranges in minutes; empty when closed. */
  open: Array<{ from: number; to: number }>;
  items: AgendaItem[];
  /** Taken in a linked agenda: hours only. */
  elsewhere: Array<{ startMinute: number; endMinute: number; labels: string[]; timeLabel: string }>;
}

const HOUR_HEIGHT = 60;

const TONES: Record<AppointmentStatus, string> = {
  PENDING: "border-l-warning bg-warning-soft/80 text-foreground",
  CONFIRMED: "border-l-foreground/60 bg-card text-foreground",
  COMPLETED: "border-l-success bg-success-soft/80 text-foreground",
  NO_SHOW: "border-l-destructive bg-danger-soft/80 text-foreground/80",
  CANCELLED: "border-l-border bg-muted/60 text-muted-foreground line-through",
  RESCHEDULED: "border-l-border bg-muted/60 text-muted-foreground line-through",
};

export function AgendaWeek({ days, firstHour, lastHour, nowMinute, today, canWrite, confirmationOn }: { days: AgendaDay[]; firstHour: number; lastHour: number; nowMinute: number | null; today: string; canWrite: boolean; confirmationOn: boolean }) {
  const [selected, setSelected] = useState<AgendaItem | null>(null);
  const [open, setOpen] = useState(false);
  const show = (item: AgendaItem) => {
    setSelected(item);
    setOpen(true);
  };
  const hours = Array.from({ length: lastHour - firstHour }, (_, index) => firstHour + index);
  const height = hours.length * HOUR_HEIGHT;
  const top = (minute: number) => ((minute - firstHour * 60) / 60) * HOUR_HEIGHT;

  return (
    <>
      {/* Desktop: the week as a grid */}
      <div className="hidden overflow-hidden rounded-xl border border-border bg-card lg:block">
        <div className="grid grid-cols-[3.25rem_repeat(7,minmax(0,1fr))] border-b border-border">
          <span aria-hidden />
          {days.map((day) => (
            <div key={day.iso} className="border-l border-border px-2 py-3 text-center">
              <p className="text-xs text-muted-foreground">{day.weekday}</p>
              <p
                className={cn(
                  "mx-auto mt-1 flex size-8 items-center justify-center rounded-full font-heading text-base font-semibold tabular-nums",
                  day.isToday && "bg-sofia-strong text-sofia-foreground",
                )}
              >
                {day.dayNumber}
              </p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[3.25rem_repeat(7,minmax(0,1fr))]">
          <div className="relative" style={{ height }} aria-hidden>
            {hours.map((hour, index) =>
              index === 0 ? null : (
                <span key={hour} className="absolute right-2 -translate-y-1/2 text-[0.6875rem] text-muted-foreground tabular-nums" style={{ top: index * HOUR_HEIGHT }}>
                  {hour} h
                </span>
              ),
            )}
          </div>
          {days.map((day, dayIndex) => (
            <ul key={day.iso} className="relative border-l border-border bg-muted/50" style={{ height }} aria-label={`${day.weekday} ${day.dayNumber}`}>
              {day.open.map((range) => (
                <li key={range.from} role="presentation" className="absolute inset-x-0 bg-card" style={{ top: top(range.from), height: top(range.to) - top(range.from) }} />
              ))}
              {hours.map((hour, index) =>
                index === 0 ? null : <li key={hour} role="presentation" className="pointer-events-none absolute inset-x-0 border-t border-border/60" style={{ top: index * HOUR_HEIGHT }} />,
              )}
              {day.elsewhere.map((block) => {
                const start = Math.max(top(block.startMinute), 0);
                const size = Math.min(top(block.endMinute), height) - start;
                return size <= 0 ? null : (
                  <li key={`elsewhere-${block.startMinute}`} className="agenda-elsewhere absolute inset-x-0 overflow-hidden px-1.5 py-1 text-[0.6875rem] leading-tight text-muted-foreground" style={{ top: start, height: size }} title={`Pris : ${block.labels.join(", ")}`}>
                    <span className={cn("block truncate", size < 20 && "sr-only")}>{block.labels.join(", ")}</span>
                    <span className="sr-only">, heure prise dans un agenda relié, {block.timeLabel}</span>
                  </li>
                );
              })}
              {day.items.map((item, index) => {
                const size = Math.max(26, top(item.endMinute) - top(item.startMinute) - 2);
                return (
                  <li
                    key={item.id}
                    className="motion-rise absolute px-0.5"
                    style={{
                      top: top(item.startMinute) + 1,
                      height: size,
                      left: `${(item.column / item.columns) * 100}%`,
                      width: `${100 / item.columns}%`,
                      animationDelay: `${dayIndex * 35 + index * 25}ms`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => show(item)}
                      className={cn(
                        "flex size-full flex-col overflow-hidden rounded-md border border-l-[3px] border-border/80 px-1.5 py-1 text-left text-[0.6875rem] leading-tight transition-[box-shadow,transform] duration-200 outline-none hover:z-10 hover:-translate-y-px hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring",
                        TONES[item.status],
                        item.attribution && item.status === "CONFIRMED" && "border-l-sofia bg-sofia-soft/70",
                      )}
                    >
                      <span className="truncate font-semibold">{item.leadName}</span>
                      {size >= 40 ? <span className="truncate opacity-75">{item.timeLabel}</span> : null}
                      {size >= 56 ? <span className="truncate opacity-75">{item.serviceName}</span> : null}
                      <span className="sr-only">
                        {item.fullLabel}, {item.serviceName}, {APPOINTMENT_STATUS_META[item.status].label}
                      </span>
                    </button>
                  </li>
                );
              })}
              {day.isToday && nowMinute !== null && nowMinute >= firstHour * 60 && nowMinute <= lastHour * 60 ? (
                <li role="presentation" className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-sofia" style={{ top: top(nowMinute) }}>
                  <span className="absolute -top-[5px] -left-1 size-2 rounded-full bg-sofia" />
                </li>
              ) : null}
            </ul>
          ))}
        </div>
      </div>

      {/* Phone and tablet: one list per day */}
      <div className="space-y-6 lg:hidden">
        {days.map((day) => (
          <section key={day.iso} aria-label={`${day.weekday} ${day.dayNumber}`}>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <span className="capitalize">
                {day.weekday} {day.dayNumber}
              </span>
              {day.isToday ? <Badge variant="sofia">Aujourd&apos;hui</Badge> : null}
            </h3>
            {day.items.length === 0 ? <p className="text-sm text-muted-foreground">{day.open.length ? "Aucun rendez-vous." : "Fermé."}</p> : null}
            <ul className={cn("grid gap-2", day.items.length === 0 && day.elsewhere.length > 0 && "mt-2")}>
              {[...day.items, ...day.elsewhere]
                .sort((a, b) => a.startMinute - b.startMinute)
                .map((entry) =>
                  "labels" in entry ? (
                    <li key={`elsewhere-${entry.startMinute}`} className="agenda-elsewhere flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-[0.8125rem] text-muted-foreground">
                      <span className="truncate">{entry.labels.join(", ")}</span>
                      <span className="shrink-0 tabular-nums">{entry.timeLabel}</span>
                    </li>
                  ) : (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => show(entry)}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 rounded-xl border border-l-4 border-border px-3.5 py-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          TONES[entry.status],
                          entry.attribution && entry.status === "CONFIRMED" && "border-l-sofia",
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{entry.leadName}</span>
                          <span className="block truncate text-[0.8125rem] text-muted-foreground">{entry.serviceName}</span>
                        </span>
                        <span className="shrink-0 text-[0.8125rem] tabular-nums">{entry.timeLabel}</span>
                      </button>
                    </li>
                  ),
                )}
            </ul>
          </section>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          {selected ? <AppointmentDetails key={selected.id} item={selected} today={today} canWrite={canWrite} confirmationOn={confirmationOn} onDone={() => setOpen(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AppointmentDetails({ item, today, canWrite, confirmationOn, onDone }: { item: AgendaItem; today: string; canWrite: boolean; confirmationOn: boolean; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [moving, setMoving] = useState(false);
  const [confirming, setConfirming] = useState<"NO_SHOW" | "CANCELLED" | null>(null);
  const active = item.status === "PENDING" || item.status === "CONFIRMED";
  const status = APPOINTMENT_STATUS_META[item.status];

  const run = (task: () => Promise<ActionState>) =>
    startTransition(async () => {
      const result = await task();
      if (result.status === "error") {
        toast.error(result.message);
        return;
      }
      if (result.status === "success") toast.success(result.message ?? "Enregistré.");
      onDone();
    });
  const outcome = (value: AppointmentOutcome) => run(() => setAppointmentOutcomeAction({ appointmentId: item.id, outcome: value }));

  return (
    <>
      <DialogHeader>
        <DialogTitle>{item.leadName}</DialogTitle>
        <DialogDescription>{item.fullLabel}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap gap-2">
        <Badge variant={status.tone}>{status.label}</Badge>
        {item.attribution ? (
          <Badge variant="sofia">
            <SparklesIcon aria-hidden />
            {ATTRIBUTION_LABELS[item.attribution]}
          </Badge>
        ) : null}
      </div>
      <dl className="divide-y divide-border text-sm">
        {[
          ["Prestation", item.serviceName],
          ["Avec", item.practitionerName ?? "Non précisé"],
          ["Prix", item.price ?? "Non renseigné"],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {item.notes ? <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm leading-relaxed">{item.notes}</p> : null}

      <div className="flex flex-wrap gap-2">
        <Link href={`/leads/${item.leadId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Voir la fiche
        </Link>
        {item.conversationId ? (
          <Link href={`/inbox?conversation=${item.conversationId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <MessageSquareTextIcon aria-hidden />
            Conversation
          </Link>
        ) : null}
        {item.phoneHref ? (
          <a href={item.phoneHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <PhoneIcon aria-hidden />
            {item.phone}
          </a>
        ) : null}
      </div>

      {!canWrite ? null : moving ? (
        <MoveForm item={item} today={today} pending={pending} onCancel={() => setMoving(false)} onMove={(day, time) => run(() => moveAppointmentAction({ appointmentId: item.id, day, time }))} />
      ) : confirming ? (
        <div className="rounded-xl border border-border bg-muted/40 p-4">
          <p className="text-sm leading-relaxed">
            {confirming === "CANCELLED"
              ? `Annuler ce rendez-vous ? Le créneau redevient libre. ${confirmationOn ? "La cliente est prévenue par email si sa fiche contient une adresse." : "La cliente n'est pas prévenue automatiquement."}`
              : "Marquer la cliente comme absente ? Le montant ne sera pas compté."}
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setConfirming(null)} disabled={pending}>
              Retour
            </Button>
            <Button variant="destructive" size="sm" onClick={() => outcome(confirming)} disabled={pending}>
              {confirming === "CANCELLED" ? "Annuler le rendez-vous" : "Confirmer l'absence"}
            </Button>
          </div>
        </div>
      ) : active || item.status === "NO_SHOW" ? (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {item.started && active ? (
            <>
              <Button size="sm" onClick={() => outcome("COMPLETED")} disabled={pending}>
                <CheckIcon aria-hidden />
                Elle est venue
              </Button>
              <Button size="sm" variant="outline" onClick={() => setConfirming("NO_SHOW")} disabled={pending}>
                <UserXIcon aria-hidden />
                Absente
              </Button>
            </>
          ) : null}
          {!item.started && item.status === "PENDING" ? (
            <Button size="sm" onClick={() => outcome("CONFIRMED")} disabled={pending}>
              <CheckIcon aria-hidden />
              Confirmer
            </Button>
          ) : null}
          {item.serviceId ? (
            <Button size="sm" variant="outline" onClick={() => setMoving(true)} disabled={pending}>
              <CalendarClockIcon aria-hidden />
              {active ? "Déplacer" : "Reprendre rendez-vous"}
            </Button>
          ) : null}
          {active ? (
            <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirming("CANCELLED")} disabled={pending}>
              <XIcon aria-hidden />
              Annuler
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function MoveForm({ item, today, pending, onCancel, onMove }: { item: AgendaItem; today: string; pending: boolean; onCancel: () => void; onMove: (day: string, time: string) => void }) {
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<SlotState>({ status: "idle" });
  const request = useRef(0);

  const load = async (value: string) => {
    setDay(value);
    setTime("");
    if (!value || !item.serviceId) return setSlots({ status: "idle" });
    const current = ++request.current;
    setSlots({ status: "loading" });
    const result = await freeSlotsAction({ serviceId: item.serviceId, practitionerId: "", day: value, excludeId: item.id });
    if (current !== request.current) return;
    setSlots(result.status === "ok" ? { status: "ready", slots: result.slots } : { status: "error", message: result.message });
  };

  return (
    <div className="grid gap-3 border-t border-border pt-4">
      <label className="grid gap-2 text-sm font-medium">
        Nouvelle date
        <Input type="date" min={today} value={day} onChange={(event) => void load(event.target.value)} />
      </label>
      <SlotPicker state={slots} value={time} onChange={setTime} idle="Choisissez une date pour voir les créneaux libres." />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          Retour
        </Button>
        <Button size="sm" onClick={() => onMove(day, time)} disabled={pending || !day || !time}>
          Valider le nouveau créneau
        </Button>
      </div>
    </div>
  );
}
