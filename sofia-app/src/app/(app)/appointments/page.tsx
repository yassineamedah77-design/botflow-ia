import { CalendarX2Icon, ChevronLeftIcon, ChevronRightIcon, ClipboardCheckIcon, ClockIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { AgendaWeek, type AgendaDay, type AgendaItem } from "@/components/appointments/agenda-week";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { addIsoDays, clockToMinutes, isoWeekStart, layoutDay, minutesToClock, parseIsoDay } from "@/lib/appointments";
import { mergeBusyBlocks, type BusyBlock } from "@/lib/calendars";
import { formatCurrency } from "@/lib/format";
import { formatIsoDay, isoDayInZone } from "@/lib/knowledge-dates";
import { formatPhone } from "@/lib/phone";
import { formatClockTime } from "@/lib/pricing";
import { zonedParts, zonedTimeToUtc } from "@/lib/timezone";
import { requireTenant } from "@/server/auth/dal";
import { loadAutomationSettings } from "@/server/automations/engine";
import { listFailingCalendars, loadExternalBusy, refreshCalendars } from "@/server/calendars/sync";
import { withTenant } from "@/server/db/context";
import { countAppointmentsToClose, getAgendaSettings, getLeadOption, listAppointments } from "@/server/services/appointments";

export const metadata: Metadata = { title: "Rendez-vous" };

const LEGEND = [
  ["À confirmer", "bg-warning"],
  ["Confirmé, grâce à SOFIA", "bg-sofia"],
  ["Confirmé, pris par l'équipe", "bg-foreground/60"],
  ["Honoré", "bg-success"],
  ["Absente", "bg-destructive"],
] as const;

/** The page shows what the other agendas said a moment ago rather than keep the team waiting. */
const CALENDARS_MAX_AGE = 5 * 60_000;
const CALENDARS_BUDGET = 4_000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clock = (date: Date, timeZone: string) => {
  const { hour, minute } = zonedParts(date, timeZone);
  return formatClockTime(`${hour}:${String(minute).padStart(2, "0")}`);
};

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="bg-card p-4 sm:p-5">
      <p className="text-[0.8125rem] text-muted-foreground">{label}</p>
      <p className="mt-2 text-[1.75rem] leading-none font-semibold tracking-[-0.035em]">{value}</p>
      {detail ? <p className="mt-2 text-xs text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

export default async function AppointmentsPage(props: PageProps<"/appointments">) {
  const ctx = await requireTenant();
  const { date, lead } = await props.searchParams;
  const { id: organizationId, timezone, currency } = ctx.organization;
  const now = new Date();
  const today = isoDayInZone(now, timezone);
  const day = typeof date === "string" && parseIsoDay(date) ? date : today;
  const monday = isoWeekStart(day);
  const isoDays = Array.from({ length: 7 }, (_, index) => addIsoDays(monday, index));
  const range = {
    from: zonedTimeToUtc(parseIsoDay(monday)!, timezone),
    to: zonedTimeToUtc(parseIsoDay(addIsoDays(monday, 7))!, timezone),
  };
  const leadId = typeof lead === "string" && UUID_PATTERN.test(lead) ? lead : null;

  await refreshCalendars(organizationId, CALENDARS_MAX_AGE, CALENDARS_BUDGET);
  const { items, external, failing, settings, toClose, initialLead, confirmationOn } = await withTenant(organizationId, async (tx) => ({
    items: await listAppointments(tx, organizationId, range),
    external: await loadExternalBusy(tx, organizationId, range),
    failing: await listFailingCalendars(tx, organizationId),
    settings: await getAgendaSettings(tx, organizationId),
    toClose: await countAppointmentsToClose(tx, organizationId, now),
    initialLead: leadId ? await getLeadOption(tx, organizationId, leadId) : null,
    confirmationOn: (await loadAutomationSettings(tx, organizationId)).APPOINTMENT_CONFIRMATION.isEnabled,
  }));

  const visible = items.filter((item) => item.status !== "CANCELLED");
  const days: AgendaDay[] = isoDays.map((iso) => {
    const parts = parseIsoDay(iso)!;
    const ofDay = visible.filter((item) => isoDayInZone(item.startsAt, timezone) === iso);
    const midnight = zonedTimeToUtc(parts, timezone).getTime();
    const nextMidnight = zonedTimeToUtc({ ...parts, day: parts.day + 1 }, timezone).getTime();
    const minuteOf = (instant: number) => {
      const { hour, minute } = zonedParts(new Date(instant), timezone);
      return hour * 60 + minute;
    };
    const elsewhere = mergeBusyBlocks(
      external
        .filter((entry) => entry.startsAt.getTime() < nextMidnight && entry.endsAt.getTime() > midnight)
        .map((entry): BusyBlock => ({
          startMinute: entry.startsAt.getTime() <= midnight ? 0 : minuteOf(entry.startsAt.getTime()),
          endMinute: entry.endsAt.getTime() >= nextMidnight ? 24 * 60 : minuteOf(entry.endsAt.getTime()),
          labels: [entry.label],
        })),
    );
    return {
      iso,
      weekday: formatIsoDay(iso, "fr-FR", { weekday: "long" }),
      dayNumber: String(parts.day),
      isToday: iso === today,
      open: settings.hours.filter((entry) => entry.dayOfWeek === parts.weekday).map((entry) => ({ from: clockToMinutes(entry.opensAt), to: clockToMinutes(entry.closesAt) })),
      elsewhere: elsewhere.map((block) => ({
        ...block,
        timeLabel: block.startMinute === 0 && block.endMinute === 24 * 60 ? "toute la journée" : `${formatClockTime(minutesToClock(block.startMinute))} – ${formatClockTime(minutesToClock(block.endMinute))}`,
      })),
      items: layoutDay(ofDay, timezone).map(({ item, startMinute, endMinute, column, columns }): AgendaItem => {
        const timeLabel = `${clock(item.startsAt, timezone)} – ${clock(item.endsAt, timezone)}`;
        return {
          id: item.id,
          leadId: item.leadId,
          leadName: item.leadName,
          phone: item.leadPhone ? formatPhone(item.leadPhone) : null,
          phoneHref: item.leadPhone ? `tel:${item.leadPhone}` : null,
          serviceId: item.serviceId,
          serviceName: item.serviceName ?? "Prestation non précisée",
          practitionerName: item.practitionerName,
          status: item.status,
          attribution: item.attribution,
          conversationId: item.conversationId,
          notes: item.notes,
          price: item.priceCents === null ? null : formatCurrency(item.priceCents, currency),
          timeLabel,
          fullLabel: `${formatIsoDay(iso, "fr-FR", { weekday: "long", day: "numeric", month: "long" })}, ${timeLabel}`,
          started: item.startsAt <= now,
          startMinute,
          endMinute,
          column,
          columns,
        };
      }),
    };
  });

  const starts = [...days.flatMap((entry) => [...entry.open.map((slot) => slot.from), ...entry.items.map((item) => item.startMinute)])];
  const ends = [...days.flatMap((entry) => [...entry.open.map((slot) => slot.to), ...entry.items.map((item) => item.endMinute)])];
  const firstHour = Math.floor((starts.length ? Math.min(...starts) : 9 * 60) / 60);
  const lastHour = Math.min(24, Math.ceil((ends.length ? Math.max(...ends) : 19 * 60) / 60));
  const nowParts = zonedParts(now, timezone);

  const booked = visible.filter((item) => item.status !== "NO_SHOW");
  const planned = booked.reduce((total, item) => total + (item.priceCents ?? 0), 0);
  const bySofia = booked.filter((item) => item.attribution).length;
  const canWrite = ctx.can("appointments:write");
  const weekLabel = `${formatIsoDay(monday, "fr-FR", { day: "numeric", month: "long" })} – ${formatIsoDay(isoDays[6]!, "fr-FR", { day: "numeric", month: "long", year: "numeric" })}`;
  const arrow = buttonVariants({ variant: "outline", size: "icon-sm" });

  return (
    <>
      <PageHeader
        title="Rendez-vous"
        description="L'agenda de votre établissement, y compris les rendez-vous obtenus grâce à SOFIA."
        actions={
          canWrite && settings.services.length ? (
            <NewAppointmentDialog
              key={initialLead?.id ?? "new"}
              services={settings.services.map(({ id, name, durationMinutes }) => ({ id, name, durationMinutes }))}
              practitioners={settings.practitioners}
              today={today}
              initialDay={day}
              initialLead={initialLead}
              confirmationOn={confirmationOn}
              defaultOpen={Boolean(initialLead)}
            />
          ) : null
        }
      />

      <div className="space-y-6">
        {settings.hours.length === 0 ? (
          <Alert variant="warning">
            <ClockIcon aria-hidden />
            <AlertDescription>
              Vos horaires d&apos;ouverture ne sont pas renseignés : aucun créneau ne peut être proposé.{" "}
              <Link href="/onboarding/hours" className="font-medium underline underline-offset-4">
                Ajouter mes horaires
              </Link>
            </AlertDescription>
          </Alert>
        ) : null}
        {failing.length > 0 ? (
          <Alert variant="warning">
            <CalendarX2Icon aria-hidden />
            <AlertDescription>
              SOFIA ne peut plus lire {failing.map((link) => `« ${link.label} »`).join(", ")} : elle vous transmet les demandes au lieu de réserver.{" "}
              <Link href="/settings/calendars" className="font-medium underline underline-offset-4">
                Voir mes agendas
              </Link>
            </AlertDescription>
          </Alert>
        ) : null}
        {toClose > 0 ? (
          <Alert variant="info">
            <ClipboardCheckIcon aria-hidden />
            <AlertDescription>
              {toClose} rendez-vous passé{toClose > 1 ? "s" : ""} à clôturer : indiquez si la cliente est venue, pour que le chiffre d&apos;affaires soit compté.
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
          <Figure label="Cette semaine" value={String(booked.length)} detail={booked.length === 1 ? "rendez-vous" : "rendez-vous pris"} />
          <Figure label="Grâce à SOFIA" value={String(bySofia)} detail="obtenus en conversation" />
          <Figure label="Valeur de la semaine" value={formatCurrency(planned, currency)} detail="au prix des prestations" />
          <Figure label="No-shows" value={String(visible.length - booked.length)} detail="clientes absentes" />
        </div>

        <section aria-labelledby="week-title">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="week-title" className="text-lg font-semibold">
              {weekLabel}
            </h2>
            <nav aria-label="Semaine" className="flex items-center gap-2">
              <Link href={`/appointments?date=${addIsoDays(monday, -7)}`} className={arrow} aria-label="Semaine précédente" scroll={false}>
                <ChevronLeftIcon aria-hidden />
              </Link>
              <Link href="/appointments" className={buttonVariants({ variant: "outline", size: "sm" })} scroll={false}>
                Aujourd&apos;hui
              </Link>
              <Link href={`/appointments?date=${addIsoDays(monday, 7)}`} className={arrow} aria-label="Semaine suivante" scroll={false}>
                <ChevronRightIcon aria-hidden />
              </Link>
            </nav>
          </div>
          <AgendaWeek
            key={monday}
            days={days}
            firstHour={firstHour}
            lastHour={lastHour}
            nowMinute={nowParts.hour * 60 + nowParts.minute}
            today={today}
            canWrite={canWrite}
            confirmationOn={confirmationOn}
          />
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground" aria-label="Couleurs de l'agenda">
            {LEGEND.map(([label, color]) => (
              <li key={label} className="flex items-center gap-2">
                <span className={`size-2.5 rounded-[3px] ${color}`} aria-hidden />
                {label}
              </li>
            ))}
            {external.length > 0 ? (
              <li className="flex items-center gap-2">
                <span className="agenda-elsewhere size-2.5 rounded-[3px] ring-1 ring-foreground/15" aria-hidden />
                Pris dans un agenda relié
              </li>
            ) : null}
          </ul>
        </section>
      </div>
    </>
  );
}
