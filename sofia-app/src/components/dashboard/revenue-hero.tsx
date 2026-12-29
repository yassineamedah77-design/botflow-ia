import { cn } from "cn";
import { ArrowDownRightIcon, ArrowUpRightIcon, InfoIcon, MoveRightIcon } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AttributionType } from "@/lib/crm";
import { deltaTone, formatDelta, relativeChange } from "@/lib/dashboard";
import { formatCurrency } from "@/lib/format";
import type { PendingRevenue, RecoveredRevenue } from "@/server/services/revenue";

import { RollingNumber } from "./rolling-number";

/** Tints of the coral on the wine surface, from the brightest down. */
const REASONS: Array<{ type: AttributionType; label: string; color: string }> = [
  { type: "APPOINTMENT_GENERATED", label: "Rendez-vous générés", color: "#ff9b75" },
  { type: "LEAD_RECOVERED", label: "Leads récupérés", color: "#ffffff" },
  { type: "NO_SHOW_RECOVERED", label: "No-shows récupérés", color: "#d08c98" },
  { type: "CLIENT_REACTIVATED", label: "Clientes réactivées", color: "#ffc9a8" },
];

/**
 * Main dashboard card (specification §12 and §13): revenue recovered thanks
 * to SOFIA over the period, its change, and where it comes from. Only
 * appointments that took place count; what is booked but not honoured yet
 * is shown apart, as an estimate.
 */
export function RevenueHero({
  revenue,
  previousCents,
  pending,
  periodLabel,
  comparison,
  currency,
}: {
  revenue: RecoveredRevenue;
  previousCents: number;
  pending: PendingRevenue;
  periodLabel: string;
  comparison: string;
  currency: string;
}) {
  const delta = { value: relativeChange(revenue.totalCents, previousCents), unit: "percent" as const, goodWhen: "up" as const };
  const tone = deltaTone(delta);
  const DeltaIcon = tone === "neutral" ? MoveRightIcon : (delta.value ?? 0) > 0 ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <section aria-labelledby="revenue-title" className="flex flex-col rounded-2xl bg-wine p-6 text-wine-foreground sm:p-8">
      <h2 id="revenue-title" className="flex items-center gap-2 text-[0.9375rem] font-normal tracking-normal text-white/75">
        CA récupéré grâce à SOFIA
        <Tooltip>
          <TooltipTrigger className="rounded-full text-white/60 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-wine-accent">
            <InfoIcon className="size-3.5" aria-hidden />
            <span className="sr-only">Comment ce montant est calculé</span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs leading-relaxed">
            Rendez-vous générés, leads récupérés, no-shows récupérés et clientes réactivées par SOFIA, au prix de la prestation.
            Seuls les rendez-vous honorés pendant la période comptent, chacun une seule fois.
          </TooltipContent>
        </Tooltip>
      </h2>

      <p className="mt-3 text-[3.25rem] leading-none font-semibold tracking-[-0.035em] sm:text-[4.25rem]">
        <RollingNumber key={periodLabel} value={formatCurrency(revenue.totalCents, currency)} />
      </p>
      <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-white/70">
        {tone === "none" ? (
          <span>Rien sur la période précédente</span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1 font-medium text-white">
              <DeltaIcon className={cn("size-4", tone !== "neutral" && "text-wine-accent")} aria-hidden />
              {formatDelta(delta)}
            </span>
            <span title={comparison}>face à la période précédente</span>
          </>
        )}
      </p>

      {/* Where it comes from: one bar for the whole, then its parts. */}
      <div className="mt-auto pt-10">
        <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
          {revenue.totalCents > 0
            ? REASONS.map((reason, index) => {
                const { amountCents } = revenue.byType[reason.type];
                return amountCents > 0 ? (
                  <span
                    key={reason.type}
                    className="motion-grow-x h-full min-w-1.5"
                    style={{ flexGrow: amountCents, backgroundColor: reason.color, animationDelay: `${200 + index * 90}ms` }}
                  />
                ) : null;
              })
            : null}
        </div>
        <ul className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2 2xl:grid-cols-4">
          {REASONS.map((reason) => {
            const { amountCents, appointments } = revenue.byType[reason.type];
            return (
              <li key={reason.type} className="flex gap-2.5">
                <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: reason.color }} aria-hidden />
                <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3 2xl:block">
                  <span className="text-[0.8125rem] leading-snug text-white/70">{reason.label}</span>
                  <span className="text-[0.9375rem] font-medium whitespace-nowrap tabular-nums 2xl:mt-0.5 2xl:block">
                    {formatCurrency(amountCents, currency)}
                    <span className="ml-1.5 text-[0.8125rem] font-normal text-white/60">
                      {appointments} <abbr title="rendez-vous" className="no-underline">rdv</abbr>
                    </span>
                  </span>
                </span>
              </li>
            );
          })}
        </ul>

        <p className="mt-6 border-t border-white/12 pt-4 text-[0.8125rem] leading-relaxed text-white/70">
          {pending.appointments > 0 ? (
            <>
              <span className="font-medium text-white">{formatCurrency(pending.amountCents, currency)} à venir</span> avec {pending.appointments}{" "}
              rendez-vous pris par SOFIA, comptés une fois la prestation réalisée.
            </>
          ) : revenue.totalCents === 0 ? (
            "Les premiers montants apparaîtront dès que SOFIA aura converti des conversations en rendez-vous honorés."
          ) : (
            "Aucun rendez-vous pris par SOFIA en attente."
          )}
        </p>
      </div>
    </section>
  );
}
