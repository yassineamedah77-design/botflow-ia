import { cn } from "cn";
import { DownloadIcon, LockIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { BreakdownCard } from "@/components/analytics/breakdown-card";
import { MessageHoursCard } from "@/components/analytics/message-hours-card";
import { PageHeader } from "@/components/app/page-header";
import { KpiGroup, type KpiItem } from "@/components/dashboard/kpi";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ANALYTICS_PRESETS, resolveAnalyticsPeriod } from "@/lib/analytics";
import { LEAD_SOURCE_LABELS } from "@/lib/crm";
import { relativeChange, type Delta } from "@/lib/dashboard";
import { formatCurrency, formatNumber, formatPercent } from "@/lib/format";
import { isoDayInZone } from "@/lib/knowledge-dates";
import { requireTenant } from "@/server/auth/dal";
import { withTenant } from "@/server/db/context";
import { getMessageHours, getPractitionerBreakdown, getServiceBreakdown, getSourceBreakdown } from "@/server/services/analytics";
import { getDashboardMetrics } from "@/server/services/dashboard";

export const metadata: Metadata = { title: "Analytics" };

const MIN_COMPARABLE_LEADS = 10;

const change = (current: number, previous: number, goodWhen: Delta["goodWhen"] = "up"): Delta => ({
  value: relativeChange(current, previous),
  unit: "percent",
  goodWhen,
  fromZero: previous === 0 && current > 0,
});

export default async function AnalyticsPage(props: PageProps<"/analytics">) {
  const ctx = await requireTenant();
  if (!ctx.can("analytics:read")) {
    return (
      <>
        <PageHeader title="Analytics" />
        <Alert>
          <LockIcon aria-hidden />
          <AlertDescription>Vous n&apos;avez pas accès aux analyses de l&apos;établissement.</AlertDescription>
        </Alert>
      </>
    );
  }
  const { id: organizationId, timezone, currency } = ctx.organization;
  const now = new Date();
  const period = resolveAnalyticsPeriod(await props.searchParams, now, timezone);

  const [current, previous, breakdowns, hours] = await Promise.all([
    withTenant(organizationId, (tx) => getDashboardMetrics(tx, organizationId, period.current)),
    withTenant(organizationId, (tx) => getDashboardMetrics(tx, organizationId, period.previous)),
    withTenant(organizationId, async (tx) => ({
      services: await getServiceBreakdown(tx, organizationId, period.current),
      practitioners: await getPractitionerBreakdown(tx, organizationId, period.current),
      sources: await getSourceBreakdown(tx, organizationId, period.current),
    })),
    withTenant(organizationId, (tx) => getMessageHours(tx, organizationId, period.current, timezone)),
  ]);

  const items: KpiItem[] = [
    {
      key: "revenue",
      label: "CA généré",
      value: formatCurrency(current.revenueGeneratedCents, currency),
      hint: "Prix des rendez-vous honorés pendant la période, quelle que soit leur origine.",
      delta: change(current.revenueGeneratedCents, previous.revenueGeneratedCents),
    },
    {
      key: "recovered",
      label: "CA récupéré par SOFIA",
      value: formatCurrency(current.revenue.totalCents, currency),
      hint: "Part du CA due à SOFIA, rendez-vous honorés uniquement, chacun compté une seule fois.",
      delta: change(current.revenue.totalCents, previous.revenue.totalCents),
    },
    {
      key: "conversion",
      label: "Taux de conversion",
      value: current.conversionRate === null ? "—" : formatPercent(current.conversionRate),
      hint: "Part des nouveaux contacts de la période qui ont réservé avant sa fin.",
      delta: {
        // A rate over a handful of contacts says nothing worth comparing with.
        value: current.conversionRate !== null && previous.conversionRate !== null && previous.incomingLeads >= MIN_COMPARABLE_LEADS ? current.conversionRate - previous.conversionRate : null,
        unit: "points",
        goodWhen: "up",
      },
    },
    {
      key: "noshow",
      label: "No-shows",
      value: formatNumber(current.noShows),
      hint: "Rendez-vous manqués sans prévenir pendant la période.",
      delta: change(current.noShows, previous.noShows, "down"),
    },
  ];
  const mostLeads = Math.max(0, ...breakdowns.sources.map((row) => row.leads));

  return (
    <>
      <PageHeader
        title="Analytics"
        description="D'où vient votre chiffre d'affaires, et quand vos clientes vous écrivent."
        actions={
          <a href={`/api/analytics/export?from=${period.from}&to=${period.to}`} className={buttonVariants({ variant: "outline" })} download>
            <DownloadIcon aria-hidden />
            Exporter (Excel)
          </a>
        }
      />

      <div className="mb-8 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h2 className="text-lg font-semibold">{period.label}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{period.comparison}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <nav aria-label="Période" className="flex rounded-lg border border-border bg-card p-0.5 shadow-xs">
            {ANALYTICS_PRESETS.map((option) => (
              <Link
                key={option.key}
                href={`/analytics?days=${option.key}`}
                scroll={false}
                aria-current={period.preset === option.key ? "page" : undefined}
                className={cn(
                  "flex-1 rounded-md px-3 py-1.5 text-center text-[0.8125rem] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40",
                  period.preset === option.key && "bg-primary text-primary-foreground hover:text-primary-foreground",
                )}
              >
                {option.label}
              </Link>
            ))}
          </nav>
          <form action="/analytics" className="flex items-center gap-2" key={`${period.from}-${period.to}`}>
            <Input type="date" name="from" aria-label="Du" defaultValue={period.from} max={isoDayInZone(now, timezone)} required className="h-9 min-w-0" />
            <Input type="date" name="to" aria-label="Au" defaultValue={period.to} max={isoDayInZone(now, timezone)} required className="h-9 min-w-0" />
            <Button type="submit" variant="outline">
              Voir
            </Button>
          </form>
        </div>
      </div>

      <div className="space-y-8">
        <KpiGroup title="Résultats" items={items} comparison={period.comparison} />
        <MessageHoursCard data={hours} />
        <div className="grid gap-6 lg:grid-cols-2">
          <BreakdownCard
            title="Par prestation"
            description="Chiffre d'affaires honoré, à la date du rendez-vous."
            rows={breakdowns.services}
            missing="Prestation non précisée"
            currency={currency}
          />
          <BreakdownCard
            title="Par praticienne"
            description="Chiffre d'affaires honoré, à la date du rendez-vous."
            rows={breakdowns.practitioners}
            missing="Non précisée"
            currency={currency}
          />
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>D&apos;où viennent vos nouveaux contacts</CardTitle>
              <CardDescription>Contacts arrivés pendant la période, et part de ceux qui ont pris rendez-vous depuis. Le fichier clients importé n&apos;est pas compté.</CardDescription>
            </CardHeader>
            <CardContent>
              {breakdowns.sources.length === 0 ? (
                <p className="py-6 text-sm text-muted-foreground">Aucun nouveau contact sur cette période.</p>
              ) : (
                <ol className="space-y-4">
                  {breakdowns.sources.map((row, index) => (
                    <li key={row.source} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_minmax(0,1fr)_13rem]">
                      <span className="truncate font-medium">{LEAD_SOURCE_LABELS[row.source]}</span>
                      <span className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <span
                          className="motion-grow-x flex h-full overflow-hidden rounded-full bg-viz-muted"
                          style={{ width: `${(row.leads / mostLeads) * 100}%`, animationDelay: `${index * 80}ms` }}
                        >
                          <span className="h-full rounded-full bg-viz-sofia" style={{ width: `${(row.booked / row.leads) * 100}%` }} />
                        </span>
                      </span>
                      <span className="col-span-2 text-[0.8125rem] text-muted-foreground tabular-nums sm:col-span-1 sm:text-right">
                        {row.leads} contact{row.leads > 1 ? "s" : ""}, {formatPercent(row.booked / row.leads)} ont réservé
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
