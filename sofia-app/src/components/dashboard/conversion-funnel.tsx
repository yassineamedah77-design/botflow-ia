import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPercent } from "@/lib/format";

const STEP_COLORS = ["bg-viz-step-1", "bg-viz-step-2", "bg-viz-step-3", "bg-viz-step-4"];

/**
 * Conversion funnel of the period (specification §12, "conversions"): the
 * incoming leads, then how many were qualified, booked and came. Four columns
 * on one baseline, an ordinal ramp from coral to wine, every value labelled.
 */
export function ConversionFunnel({
  incoming,
  qualified,
  booked,
  showed,
}: {
  incoming: number;
  qualified: number;
  booked: number;
  showed: number;
}) {
  const steps = [
    { label: "Entrants", value: incoming },
    { label: "Qualifiés", value: qualified },
    { label: "Réservations", value: booked },
    { label: "Visites", value: showed },
  ];

  return (
    <Card size="lg" className="h-full rounded-2xl">
      <CardHeader>
        <CardTitle>De la question à la visite</CardTitle>
        <CardDescription>Ce que sont devenus les leads de la période.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {incoming === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">Aucun lead entrant sur cette période.</p>
        ) : (
          <ol className="grid min-h-64 flex-1 grid-cols-4 gap-2 sm:gap-3">
            {steps.map((step, index) => (
              <li key={step.label} className="flex flex-col">
                <div className="flex flex-1 flex-col justify-end">
                  <span className="mb-2 text-xl leading-none font-semibold tracking-[-0.03em] text-foreground">{step.value}</span>
                  <span
                    className={`motion-grow-y block min-h-1 rounded-md ${STEP_COLORS[index]}`}
                    style={{ animationDelay: `${120 + index * 90}ms`, height: `${(step.value / incoming) * 86}%` }}
                    aria-hidden
                  />
                </div>
                <span className="mt-3 text-[0.8125rem] leading-tight text-foreground">{step.label}</span>
                <span className="mt-1 text-xs text-muted-foreground tabular-nums">{index > 0 ? formatPercent(step.value / incoming) : "100 %"}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
